import {
  ARTWORK,
  deliveredOn,
  EDITION_NUMBER,
  editionOf,
  FIRST_DELIVERY,
  type ArtistSaleEdition,
} from '@/lib/artistSales/listArtistSales'
import prisma from '@/lib/prisma'

import { madridYearMonth } from './panelView'

/**
 * The gallerists' cuts as money owed and paid (docs/gallerist-cut GC4/GC5; decisions 6, 12, 13):
 * one ledger that the gallerist's Sales page and the admin's statements both read, so they never
 * disagree. Server only; never the buyer (explicit selects).
 *
 *  - A **cut** entry: a line whose order is Done (the artist's Sales rows, rule 3) with a stored
 *    cut; or one already paid on a statement, even if refunded since (what was paid stays paid).
 *  - A **refund** entry (negative): a line paid on a statement and refunded since (or its artist
 *    payout reversed). It is taken off the gallerist's next statement.
 *  - A refund before the gallerist was paid: no entry at all (cancelled with the sale).
 *
 * Each entry sits in a statement month (Europe/Madrid): the month of the statement that paid it;
 * else, for a cut, the month the order was Done, and for a refund, the month of the refund. A month
 * whose statement is already paid takes nothing new: a late entry moves to the next month without
 * a paid statement for that gallerist and currency.
 */

export type LedgerStatement = { id: string; year: number; month: number; paidAt: string }

export type LedgerEntry = {
  /** `cut:item:<id>`, `refund:order:<id>`… */
  key: string
  kind: 'cut' | 'refund'
  /** The sold line: a cart line, or a legacy single-print order. */
  line: { itemId: string | null; orderId: string | null }
  galleristId: string
  artistId: string
  artistName: string
  /** ISO. The order Done for this line (the artist paid). */
  doneAt: string
  /** ISO. The print reached its buyer. */
  deliveredAt: string
  /** ISO. The refund, for a refund entry. */
  refundedAt: string | null
  year: number
  month: number
  /** The statement that paid this entry (a cut) or took it off (a refund); null = still open. */
  statement: LedgerStatement | null
  quantity: number
  cutPct: number
  /** Positive for a cut, negative for a refund. */
  cents: number
  currency: string
  artworkId: string
  artworkTitle: string
  artworkImageUrl: string | null
  edition: ArtistSaleEdition
}

const ARTIST = { select: { id: true, name: true, lastName: true } } as const
const STATEMENT_LINES = {
  select: {
    kind: true,
    statement: { select: { id: true, year: true, month: true, paidAt: true } },
  },
} as const
/** The refund's time: "Refund issued", logged when the admin refunds the buyer. */
const REFUND_EVENT = { kind: 'admin_action', message: 'Refund issued' } as const

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

type Raw = {
  key: string
  line: { itemId: string | null; orderId: string | null }
  galleristId: string
  artist: { id: string; name: string; lastName: string }
  paidOutAt: Date
  deliveredAt: string
  refunded: boolean
  refundedAt: Date | null
  quantity: number
  cutPct: number
  cutCents: number
  currency: string
  artwork: { id: string; title: string; imageUrl: string | null }
  edition: ArtistSaleEdition
  lines: { kind: string; statement: { id: string; year: number; month: number; paidAt: Date } }[]
}

const monthIndex = (year: number, month: number) => year * 12 + (month - 1)
const fromIndex = (index: number) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 })

export async function loadCutLedger(
  galleristId?: string,
  now = new Date(),
): Promise<LedgerEntry[]> {
  const gallerist = galleristId ?? { not: null }
  const [items, singles, paidStatements] = await Promise.all([
    prisma.printOrderItem.findMany({
      where: {
        galleristUserId: gallerist,
        galleristCents: { not: null },
        paidOutAt: { not: null },
      },
      select: {
        id: true,
        quantity: true,
        galleristUserId: true,
        galleristCutPct: true,
        galleristCents: true,
        paidOutAt: true,
        transferStatus: true,
        artistUser: ARTIST,
        order: {
          select: {
            id: true,
            currency: true,
            paymentStatus: true,
            shippedAt: true,
            events: FIRST_DELIVERY,
          },
        },
        artwork: ARTWORK,
        editionNumbers: EDITION_NUMBER,
        galleristStatementLines: STATEMENT_LINES,
      },
    }),
    prisma.printOrder.findMany({
      where: {
        items: { none: {} },
        galleristUserId: gallerist,
        galleristCents: { not: null },
        paidOutAt: { not: null },
      },
      select: {
        id: true,
        galleristUserId: true,
        galleristCutPct: true,
        galleristCents: true,
        paidOutAt: true,
        transferStatus: true,
        currency: true,
        paymentStatus: true,
        shippedAt: true,
        events: FIRST_DELIVERY,
        artistUser: ARTIST,
        artwork: ARTWORK,
        editionNumber: EDITION_NUMBER,
        galleristStatementLines: STATEMENT_LINES,
      },
    }),
    prisma.galleristStatement.findMany({
      where: galleristId ? { galleristId } : {},
      select: { galleristId: true, year: true, month: true, currency: true },
    }),
  ])

  // Refund times ("Refund issued"), only for the refunded orders.
  const refundedOrders = [
    ...items.filter((i) => i.order.paymentStatus === 'refunded').map((i) => i.order.id),
    ...singles.filter((o) => o.paymentStatus === 'refunded').map((o) => o.id),
  ]
  const refundTimes = new Map<string, Date>()
  if (refundedOrders.length > 0) {
    const events = await prisma.printOrderEvent.findMany({
      where: { orderId: { in: refundedOrders }, ...REFUND_EVENT },
      orderBy: { at: 'asc' },
      select: { orderId: true, at: true },
    })
    for (const e of events) if (!refundTimes.has(e.orderId)) refundTimes.set(e.orderId, e.at)
  }

  const raws: Raw[] = [
    ...items.map((it) => ({
      key: `item:${it.id}`,
      line: { itemId: it.id, orderId: null },
      galleristId: it.galleristUserId!,
      artist: it.artistUser,
      paidOutAt: it.paidOutAt!,
      deliveredAt: deliveredOn(it.order.events, it.order.shippedAt, it.paidOutAt!),
      refunded: it.order.paymentStatus === 'refunded' || it.transferStatus === 'reversed',
      refundedAt: refundTimes.get(it.order.id) ?? null,
      quantity: it.quantity,
      cutPct: it.galleristCutPct ?? 0,
      cutCents: it.galleristCents!,
      currency: it.order.currency.toLowerCase(),
      artwork: it.artwork,
      edition: editionOf(it.editionNumbers),
      lines: it.galleristStatementLines,
    })),
    ...singles.map((o) => ({
      key: `order:${o.id}`,
      line: { itemId: null, orderId: o.id },
      galleristId: o.galleristUserId!,
      artist: o.artistUser,
      paidOutAt: o.paidOutAt!,
      deliveredAt: deliveredOn(o.events, o.shippedAt, o.paidOutAt!),
      refunded: o.paymentStatus === 'refunded' || o.transferStatus === 'reversed',
      refundedAt: refundTimes.get(o.id) ?? null,
      quantity: 1,
      cutPct: o.galleristCutPct ?? 0,
      cutCents: o.galleristCents!,
      currency: o.currency.toLowerCase(),
      artwork: o.artwork,
      edition: editionOf(o.editionNumber ? [o.editionNumber] : []),
      lines: o.galleristStatementLines,
    })),
  ]

  // Months already paid, per gallerist and currency: nothing new goes into them.
  const paid = new Set(
    paidStatements.map(
      (s) => `${s.galleristId}:${s.currency.toLowerCase()}:${monthIndex(s.year, s.month)}`,
    ),
  )
  const open = (raw: Raw, at: Date) => {
    const { year, month } = madridYearMonth(at)
    let index = monthIndex(year, month)
    while (paid.has(`${raw.galleristId}:${raw.currency}:${index}`)) index += 1
    return fromIndex(index)
  }
  const statementOf = (s: Raw['lines'][number]['statement']): LedgerStatement => ({
    id: s.id,
    year: s.year,
    month: s.month,
    paidAt: s.paidAt.toISOString(),
  })

  const entries: LedgerEntry[] = []
  for (const raw of raws) {
    const paidCut = raw.lines.find((l) => l.kind === 'cut')?.statement ?? null
    const takenBack = raw.lines.find((l) => l.kind === 'refund')?.statement ?? null
    const base = {
      line: raw.line,
      galleristId: raw.galleristId,
      artistId: raw.artist.id,
      artistName: fullName(raw.artist),
      doneAt: raw.paidOutAt.toISOString(),
      deliveredAt: raw.deliveredAt,
      refundedAt: raw.refundedAt?.toISOString() ?? null,
      quantity: raw.quantity,
      cutPct: raw.cutPct,
      currency: raw.currency,
      artworkId: raw.artwork.id,
      artworkTitle: raw.artwork.title,
      artworkImageUrl: raw.artwork.imageUrl,
      edition: raw.edition,
    }
    if (!raw.refunded || paidCut) {
      const at = paidCut ?? open(raw, raw.paidOutAt)
      entries.push({
        ...base,
        key: `cut:${raw.key}`,
        kind: 'cut',
        year: at.year,
        month: at.month,
        statement: paidCut ? statementOf(paidCut) : null,
        cents: raw.cutCents,
      })
    }
    if (raw.refunded && paidCut) {
      const at = takenBack ?? open(raw, raw.refundedAt ?? now)
      entries.push({
        ...base,
        key: `refund:${raw.key}`,
        kind: 'refund',
        year: at.year,
        month: at.month,
        statement: takenBack ? statementOf(takenBack) : null,
        cents: -raw.cutCents,
      })
    }
  }

  // Newest month first; within a month, the newest event first.
  const when = (e: LedgerEntry) => (e.kind === 'refund' ? (e.refundedAt ?? e.doneAt) : e.doneAt)
  return entries.sort(
    (a, b) =>
      monthIndex(b.year, b.month) - monthIndex(a.year, a.month) ||
      when(b).localeCompare(when(a)) ||
      a.key.localeCompare(b.key),
  )
}
