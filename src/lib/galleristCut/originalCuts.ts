import type { Prisma } from '@/generated/prisma'
import prisma from '@/lib/prisma'
import { payableAt, type SaleStatus } from '@/lib/uniqueSales/sale'

/**
 * The gallerists' cuts on originals (docs/unique-sales UQ13): counted from the moment the artist's
 * share is payable (`payableAt`: the return window closed and the artist's invoice in), paid or not.
 * One refunded after its cut went on a statement comes back as a refund, as on prints; refunded before
 * that, there's none. With the whole split, which is open to the gallerist (owner, 2026-12-13), and
 * never the buyer (explicit select). Server only.
 */

export type OriginalSplit = {
  priceCents: number
  commissionPct: number
  commissionCents: number
  artistCents: number
}

const SALE = {
  id: true,
  status: true,
  returnsUntil: true,
  artistInvoiceAt: true,
  deliveredAt: true,
  updatedAt: true,
  priceCents: true,
  commissionPct: true,
  galleryCents: true,
  artistCents: true,
  galleristUserId: true,
  galleristCutPct: true,
  galleristCents: true,
  artistUser: { select: { id: true, name: true, lastName: true } },
  artwork: { select: { id: true, title: true, imageUrl: true } },
  galleristStatementLines: {
    select: {
      kind: true,
      statement: { select: { id: true, year: true, month: true, paidAt: true, method: true } },
    },
  },
  events: {
    where: { toStatus: 'refunded' },
    orderBy: { at: 'asc' },
    take: 1,
    select: { at: true },
  },
} as const satisfies Prisma.UniqueSaleSelect

export async function loadOriginalCuts(galleristId?: string, now = new Date()) {
  const sales = await prisma.uniqueSale.findMany({
    where: {
      galleristUserId: galleristId ?? { not: null },
      galleristCents: { not: null },
      returnsUntil: { lte: now },
      artistInvoiceAt: { not: null },
      OR: [
        { status: { in: ['delivered', 'artist_paid'] } },
        { status: 'refunded', galleristStatementLines: { some: {} } },
      ],
    },
    select: SALE,
  })
  return sales.flatMap((sale) => {
    const refunded = sale.status === 'refunded'
    const since = payableAt(
      // Refunded since: its cut was paid, so it was payable once.
      { ...sale, status: refunded ? 'artist_paid' : (sale.status as SaleStatus) },
      now,
    )
    if (!since || sale.galleristUserId === null || sale.galleristCents === null) return []
    return [
      {
        id: sale.id,
        galleristId: sale.galleristUserId,
        artist: sale.artistUser,
        artwork: sale.artwork,
        payableAt: since,
        deliveredAt: sale.deliveredAt ?? since,
        refundedAt: refunded ? (sale.events[0]?.at ?? sale.updatedAt) : null,
        cutPct: sale.galleristCutPct ?? 0,
        cutCents: sale.galleristCents,
        split: {
          priceCents: sale.priceCents,
          commissionPct: sale.commissionPct,
          commissionCents: sale.galleryCents,
          artistCents: sale.artistCents,
        } satisfies OriginalSplit,
        lines: sale.galleristStatementLines,
      },
    ]
  })
}
