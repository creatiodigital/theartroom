import prisma from '@/lib/prisma'

/**
 * The artist's Print sales (docs/artist-sales/README.md, S1): one row per print line of their work
 * that was delivered AND paid to them. A small token of trust, filled from the orders themselves.
 *
 * - Prints only: shop orders. Off-platform copies (gifts, artist copies, test prints) and unique
 *   pieces live in their own tables and never reach this query.
 * - Finished only: a payout stamped (`paidOutAt`), not reversed, on an order that wasn't refunded
 *   and was delivered. "Delivered" is `PrintOrder.shippedAt`: markDelivered stamps it (the column
 *   name is historical, it is the payout clock's start) and a reprint clears it until the
 *   replacement arrives.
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

const ARTWORK = { select: { id: true, title: true, imageUrl: true } } as const

const EDITION_NUMBER = {
  select: { number: true, variant: { select: { name: true, editionSize: true } } },
} as const

type EditionNumberRead = { number: number; variant: { name: string; editionSize: number } }

/** A payout that went out and stayed out. A manual payout has no transfer status (null). */
const PAID = {
  paidOutAt: { not: null },
  OR: [{ transferStatus: null }, { transferStatus: { not: 'reversed' } }],
}

/** Limited when the line holds numbered copies (one variant per line); open otherwise. */
function editionOf(numbers: EditionNumberRead[]): ArtistSaleEdition {
  if (numbers.length === 0) return { kind: 'open' }
  const sorted = [...numbers].sort((a, b) => a.number - b.number)
  return {
    kind: 'limited',
    numbers: sorted.map((n) => n.number),
    editionSize: sorted[0].variant.editionSize,
    variantName: sorted[0].variant.name,
  }
}

export async function listArtistSales(artistUserId: string): Promise<ArtistSaleRow[]> {
  const [items, singles] = await Promise.all([
    prisma.printOrderItem.findMany({
      where: {
        artistUserId,
        ...PAID,
        order: { paymentStatus: { not: 'refunded' }, shippedAt: { not: null } },
      },
      select: {
        id: true,
        quantity: true,
        artistCents: true,
        paidOutAt: true,
        order: { select: { currency: true, shippedAt: true } },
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
        shippedAt: { not: null },
      },
      select: {
        id: true,
        artistCents: true,
        currency: true,
        paidOutAt: true,
        shippedAt: true,
        artwork: ARTWORK,
        editionNumber: EDITION_NUMBER,
      },
    }),
  ])

  const rows: ArtistSaleRow[] = [
    ...items.map((it) => ({
      key: `item:${it.id}`,
      deliveredAt: it.order.shippedAt!.toISOString(),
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
      deliveredAt: o.shippedAt!.toISOString(),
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
