import {
  ARTWORK,
  deliveredOn,
  EDITION_NUMBER,
  editionOf,
  FIRST_DELIVERY,
  PAID,
} from '@/lib/artistSales/listArtistSales'
import prisma from '@/lib/prisma'

import type { SoldEdition } from './ledger'
import { loadOriginalCuts } from './originalCuts'

/**
 * The gallerists' counted cuts (docs/gallerist-cut, rule 3): exactly the rows of the artist's
 * Print sales (/dashboard/sales, listArtistSales: the payout stamped, not reversed, the order not
 * refunded; legacy single-print orders the same way), and then only a line that stored a cut for a
 * gallerist when the buyer paid. So a cut counts once the order is Done (delivered and the artist
 * paid), never before. An original's counts once the artist's share is payable (./originalCuts).
 *
 * Never the buyer: every relation is read with an explicit `select`. Server only.
 */

export type DoneCutLine = {
  /** `item:<PrintOrderItem id>`, `order:<PrintOrder id>` (legacy), `original:<UniqueSale id>`. */
  key: string
  galleristId: string
  artistId: string
  artistName: string
  /** ISO. The order Done for this line: the artist paid (the line's `paidOutAt`). */
  doneAt: string
  /** ISO. When the print reached its buyer, as the artist's Sales page shows it. */
  deliveredAt: string
  quantity: number
  /** The line's gallery commission, as stored when the buyer paid. */
  galleryCents: number
  /** The cut stored when the buyer paid (decision 9): never recomputed. */
  cutPct: number
  cutCents: number
  currency: string
  artworkId: string
  artworkTitle: string
  artworkImageUrl: string | null
  edition: SoldEdition
}

const ARTIST = { select: { id: true, name: true, lastName: true } } as const

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

/** Every counted cut, or one gallerist's. Newest Done first. */
export async function loadDoneCutLines(galleristId?: string): Promise<DoneCutLine[]> {
  const gallerist = galleristId ?? { not: null }
  const [items, singles, originals] = await Promise.all([
    prisma.printOrderItem.findMany({
      where: {
        ...PAID,
        order: { paymentStatus: { not: 'refunded' } },
        galleristUserId: gallerist,
        galleristCents: { not: null },
      },
      select: {
        id: true,
        quantity: true,
        galleryCents: true,
        galleristUserId: true,
        galleristCutPct: true,
        galleristCents: true,
        paidOutAt: true,
        artistUser: ARTIST,
        order: { select: { currency: true, shippedAt: true, events: FIRST_DELIVERY } },
        artwork: ARTWORK,
        editionNumbers: EDITION_NUMBER,
      },
    }),
    prisma.printOrder.findMany({
      where: {
        items: { none: {} },
        ...PAID,
        paymentStatus: { not: 'refunded' },
        galleristUserId: gallerist,
        galleristCents: { not: null },
      },
      select: {
        id: true,
        galleryCents: true,
        galleristUserId: true,
        galleristCutPct: true,
        galleristCents: true,
        currency: true,
        paidOutAt: true,
        shippedAt: true,
        events: FIRST_DELIVERY,
        artistUser: ARTIST,
        artwork: ARTWORK,
        editionNumber: EDITION_NUMBER,
      },
    }),
    loadOriginalCuts(galleristId),
  ])

  const lines: DoneCutLine[] = [
    ...items.map((it) => ({
      key: `item:${it.id}`,
      galleristId: it.galleristUserId!,
      artistId: it.artistUser.id,
      artistName: fullName(it.artistUser),
      doneAt: it.paidOutAt!.toISOString(),
      deliveredAt: deliveredOn(it.order.events, it.order.shippedAt, it.paidOutAt!),
      quantity: it.quantity,
      galleryCents: it.galleryCents,
      cutPct: it.galleristCutPct ?? 0,
      cutCents: it.galleristCents!,
      currency: it.order.currency.toLowerCase(),
      artworkId: it.artwork.id,
      artworkTitle: it.artwork.title,
      artworkImageUrl: it.artwork.imageUrl,
      edition: editionOf(it.editionNumbers),
    })),
    ...singles.map((o) => ({
      key: `order:${o.id}`,
      galleristId: o.galleristUserId!,
      artistId: o.artistUser.id,
      artistName: fullName(o.artistUser),
      doneAt: o.paidOutAt!.toISOString(),
      deliveredAt: deliveredOn(o.events, o.shippedAt, o.paidOutAt!),
      quantity: 1,
      galleryCents: o.galleryCents,
      cutPct: o.galleristCutPct ?? 0,
      cutCents: o.galleristCents!,
      currency: o.currency.toLowerCase(),
      artworkId: o.artwork.id,
      artworkTitle: o.artwork.title,
      artworkImageUrl: o.artwork.imageUrl,
      edition: editionOf(o.editionNumber ? [o.editionNumber] : []),
    })),
    ...originals
      .filter((sale) => sale.refundedAt === null)
      .map((sale) => ({
        key: `original:${sale.id}`,
        galleristId: sale.galleristId,
        artistId: sale.artist.id,
        artistName: fullName(sale.artist),
        doneAt: sale.payableAt.toISOString(),
        deliveredAt: sale.deliveredAt.toISOString(),
        quantity: 1,
        galleryCents: sale.split.commissionCents,
        cutPct: sale.cutPct,
        cutCents: sale.cutCents,
        currency: 'eur',
        artworkId: sale.artwork.id,
        artworkTitle: sale.artwork.title,
        artworkImageUrl: sale.artwork.imageUrl,
        edition: { kind: 'original' as const },
      })),
  ]
  return lines.sort((a, b) => b.doneAt.localeCompare(a.doneAt) || a.key.localeCompare(b.key))
}
