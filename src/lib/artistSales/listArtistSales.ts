import prisma from '@/lib/prisma'

/**
 * The artist's Print sales (docs/artist-sales/README.md, S1): one row per print line of their work
 * that was delivered AND paid to them. A small token of trust, filled from the orders themselves.
 *
 * - Prints only: shop orders. Off-platform copies (gifts, artist copies, test prints) and unique
 *   pieces live in their own tables and never reach this query.
 * - Finished only: a payout stamped (`paidOutAt`), not reversed, on an order that wasn't refunded.
 *   Every payout action requires the order delivered (stage Complete), so a paid line was
 *   delivered. Its date is the FIRST delivery: the earliest "Marked delivered" event (markDelivered;
 *   the event log is append-only), else `PrintOrder.shippedAt` (which markDelivered also stamps),
 *   else the payout. A replacement reprint clears `shippedAt` and keeps the payout: the sale
 *   stands, so it stays listed with its first date.
 * - Never the buyer: every relation is read with an explicit `select`, so no buyer field is ever
 *   in the result, not even in memory.
 *
 * The same split as listArtistPayouts(): cart lines carry their own payout; a legacy single-print
 * order (no items) carries it on the order.
 */

export type ArtistSaleEdition =
  | { kind: 'open' }
  | { kind: 'limited'; numbers: number[]; editionSize: number; variantName: string }

export type ArtistSaleRow = {
  /** `item:<PrintOrderItem id>`, or `order:<PrintOrder id>` for a legacy single-print order. */
  key: string
  /** ISO. When the print reached its buyer. */
  deliveredAt: string
  /** ISO. When the artist was paid for it. */
  paidOutAt: string
  artworkId: string
  artworkTitle: string
  artworkImageUrl: string | null
  quantity: number
  edition: ArtistSaleEdition
  /** The artist's share for the whole line, in the order's currency. */
  earnedCents: number
  currency: string
}

export const ARTWORK = { select: { id: true, title: true, imageUrl: true } } as const

export const EDITION_NUMBER = {
  select: { number: true, variant: { select: { name: true, editionSize: true } } },
} as const

/** The first "Marked delivered" (advanceStage's log for markDelivered): its time only. */
export const FIRST_DELIVERY = {
  where: { kind: 'admin_action', message: 'Marked delivered' },
  orderBy: { at: 'asc' },
  take: 1,
  select: { at: true },
} as const

type EditionNumberRead = { number: number; variant: { name: string; editionSize: number } }

/**
 * A payout that went out and stayed out: Stripe ('paid'), by hand ('paid_manual') or an older row
 * with no status. Prisma's `not` drops NULLs, hence the OR. The gallerist's cuts (docs/gallerist-cut)
 * count exactly these lines too.
 */
export const PAID = {
  paidOutAt: { not: null },
  OR: [{ transferStatus: null }, { transferStatus: { not: 'reversed' } }],
}

/** Limited when the line holds numbered copies (one variant per line); open otherwise. */
export function editionOf(numbers: EditionNumberRead[]): ArtistSaleEdition {
  if (numbers.length === 0) return { kind: 'open' }
  const sorted = [...numbers].sort((a, b) => a.number - b.number)
  return {
    kind: 'limited',
    numbers: sorted.map((n) => n.number),
    editionSize: sorted[0].variant.editionSize,
    variantName: sorted[0].variant.name,
  }
}

/** ISO: the first delivery, else the stamped one, else the payout (never later than it). */
export function deliveredOn(events: { at: Date }[], shippedAt: Date | null, paidOutAt: Date): string {
  return (events[0]?.at ?? shippedAt ?? paidOutAt).toISOString()
}

export async function listArtistSales(artistUserId: string): Promise<ArtistSaleRow[]> {
  const [items, singles] = await Promise.all([
    prisma.printOrderItem.findMany({
      where: {
        artistUserId,
        ...PAID,
        order: { paymentStatus: { not: 'refunded' } },
      },
      select: {
        id: true,
        quantity: true,
        artistCents: true,
        paidOutAt: true,
        order: { select: { currency: true, shippedAt: true, events: FIRST_DELIVERY } },
        artwork: ARTWORK,
        editionNumbers: EDITION_NUMBER,
      },
    }),
    prisma.printOrder.findMany({
      where: {
        artistUserId,
        items: { none: {} },
        ...PAID,
        paymentStatus: { not: 'refunded' },
      },
      select: {
        id: true,
        artistCents: true,
        currency: true,
        paidOutAt: true,
        shippedAt: true,
        events: FIRST_DELIVERY,
        artwork: ARTWORK,
        editionNumber: EDITION_NUMBER,
      },
    }),
  ])

  const rows: ArtistSaleRow[] = [
    ...items.map((it) => ({
      key: `item:${it.id}`,
      deliveredAt: deliveredOn(it.order.events, it.order.shippedAt, it.paidOutAt!),
      paidOutAt: it.paidOutAt!.toISOString(),
      artworkId: it.artwork.id,
      artworkTitle: it.artwork.title,
      artworkImageUrl: it.artwork.imageUrl,
      quantity: it.quantity,
      edition: editionOf(it.editionNumbers),
      earnedCents: it.artistCents,
      currency: it.order.currency,
    })),
    ...singles.map((o) => ({
      key: `order:${o.id}`,
      deliveredAt: deliveredOn(o.events, o.shippedAt, o.paidOutAt!),
      paidOutAt: o.paidOutAt!.toISOString(),
      artworkId: o.artwork.id,
      artworkTitle: o.artwork.title,
      artworkImageUrl: o.artwork.imageUrl,
      quantity: 1,
      edition: editionOf(o.editionNumber ? [o.editionNumber] : []),
      earnedCents: o.artistCents,
      currency: o.currency,
    })),
  ]

  // Newest delivery first; a stable order within the same moment.
  return rows.sort(
    (a, b) =>
      b.deliveredAt.localeCompare(a.deliveredAt) ||
      b.paidOutAt.localeCompare(a.paidOutAt) ||
      a.key.localeCompare(b.key),
  )
}
