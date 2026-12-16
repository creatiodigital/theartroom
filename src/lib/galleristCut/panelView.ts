/**
 * The cuts panel's pure helpers (docs/gallerist-cut GC2, admin-cuts.dc.html): money per currency,
 * the Madrid calendar, the live euro example, the "since … · was …" line, the CSV. Client-safe, so
 * the panel, its confirm dialog and the specs say the same.
 */

import type { CurrencyTotal } from '@/lib/artistSales/salesView'
import { csvField, csvTextField } from '@/lib/csv'
import { galleryCommissionCents } from '@/lib/galleryCommission'
import { originalsSplit } from '@/lib/uniqueSales/originalsPricing'

import { formatCutPct, galleristCutCents, youKeepCents } from './cutMath'
import type { SoldCount } from './soldCount'

export type { CurrencyTotal }

/** Prints and originals, the commission on them, the gallerists' cuts and what the gallery kept, per currency. */
export type CutTotals = SoldCount & {
  commission: CurrencyTotal[]
  got: CurrencyTotal[]
  kept: CurrencyTotal[]
}

export const emptyTotals = (): CutTotals => ({
  prints: 0,
  originals: 0,
  commission: [],
  got: [],
  kept: [],
})

/** Add cents in one currency; never across currencies (rule 6). Euros first. */
export function addMoney(list: CurrencyTotal[], currency: string, cents: number): CurrencyTotal[] {
  const key = currency.toLowerCase()
  const found = list.find((t) => t.currency === key)
  const next = found
    ? list.map((t) => (t.currency === key ? { currency: key, cents: t.cents + cents } : t))
    : [...list, { currency: key, cents }]
  return next.sort((a, b) =>
    a.currency === 'eur' ? -1 : b.currency === 'eur' ? 1 : a.currency.localeCompare(b.currency),
  )
}

/** One counted line into a total: what the gallery kept is the rest of its commission (Q-GC3). */
export function addLine(
  totals: CutTotals,
  line: {
    quantity: number
    galleryCents: number
    cutCents: number
    currency: string
    edition: { kind: string }
  },
): CutTotals {
  const original = line.edition.kind === 'original'
  return {
    prints: totals.prints + (original ? 0 : line.quantity),
    originals: totals.originals + (original ? line.quantity : 0),
    commission: addMoney(totals.commission, line.currency, line.galleryCents),
    got: addMoney(totals.got, line.currency, line.cutCents),
    kept: addMoney(totals.kept, line.currency, youKeepCents(line.galleryCents, line.cutCents)),
  }
}

export function sumTotals(list: CutTotals[]): CutTotals {
  return list.reduce(
    (sum, t) => ({
      prints: sum.prints + t.prints,
      originals: sum.originals + t.originals,
      commission: t.commission.reduce((m, x) => addMoney(m, x.currency, x.cents), sum.commission),
      got: t.got.reduce((m, x) => addMoney(m, x.currency, x.cents), sum.got),
      kept: t.kept.reduce((m, x) => addMoney(m, x.currency, x.cents), sum.kept),
    }),
    emptyTotals(),
  )
}

/** Year and 1-based month of an instant in the gallery's time zone (as invoices count months). */
export function madridYearMonth(iso: string | Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(typeof iso === 'string' ? new Date(iso) : iso)
  return {
    year: Number(parts.find((p) => p.type === 'year')?.value),
    month: Number(parts.find((p) => p.type === 'month')?.value),
  }
}

/** "4 Dec": a day in the gallery's time zone. */
export const cutDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso))

/**
 * The panel's live example (admin-cuts, the blue box; the confirm dialog's table): on a print with
 * this artist price, the commission at the rate Sales › Pricing has now, the gallerist's cut at
 * `pct` and what the gallery keeps. The rate is an input, never a number in here (rule 1).
 */
export function cutExample(artistPriceCents: number, ratePct: number, pct: number | null) {
  const commission = galleryCommissionCents(artistPriceCents, ratePct / 100)
  const cut = pct === null ? 0 : galleristCutCents(commission, pct)
  return { ratePct, commission, cut, keep: youKeepCents(commission, cut) }
}

/** The example's artist price: €200, as drawn. */
export const EXAMPLE_ARTIST_PRICE_CENTS = 20000

/**
 * The same on an original at this price (docs/unique-sales UQ2): the commission comes out of the
 * price, the gallerist's cut out of the commission; the artist's share doesn't change.
 */
export function originalsCutExample(priceCents: number, commissionPct: number, pct: number | null) {
  const { commissionCents } = originalsSplit(priceCents, commissionPct)
  const cut = pct === null ? 0 : galleristCutCents(commissionCents, pct)
  return {
    ratePct: commissionPct,
    commission: commissionCents,
    cut,
    keep: youKeepCents(commissionCents, cut),
  }
}

/** The example's original: €1,000, here and on the Pricing page. */
export const EXAMPLE_ORIGINAL_PRICE_CENTS = 100_000

/** The row's quiet line: "since 4 Dec · was 15%", "assigned 3 Dec", or nothing. */
export function sinceLine(row: {
  pct: number | null
  since: string | null
  wasPct: number | null
  assignedAt: string | null
}): string {
  if (row.pct === null) return row.assignedAt ? `assigned ${cutDay(row.assignedAt)}` : ''
  const since = row.since ? `since ${cutDay(row.since)}` : ''
  const was = row.wasPct !== null ? `was ${formatCutPct(row.wasPct)}` : ''
  return [since, was].filter(Boolean).join(' · ')
}

/** The cut as a cell reads it: "20%", or "No cut set". */
export const cutLabel = (pct: number | null) => (pct === null ? 'No cut set' : formatCutPct(pct))

const centsToAmount = (cents: number) => (cents / 100).toFixed(2)

export type CutCsvRow = {
  gallerist: string
  galleristStatus: string
  artist: string
  /** Managed by this gallerist now, or a past artist with cuts in the year. */
  current: boolean
  pct: number | null
  since: string | null
  /** Their cut on originals (docs/unique-sales UQ2). */
  originalsPct: number | null
  totals: CutTotals
}

/**
 * Export CSV: one row per artist and currency (amounts never added across currencies); an artist
 * with no sales in the year gets one row with zeros in euros. Raw numbers, as the payouts export.
 */
export function cutsToCsv(year: number, rows: CutCsvRow[]): string {
  const header = [
    'Gallerist',
    'Gallerist status',
    'Artist',
    'Managed now',
    'Prints cut %',
    'Prints cut since',
    'Originals cut %',
    `Prints ${year}`,
    `Originals ${year}`,
    `Commission ${year}`,
    'Gallerist got',
    'You kept',
    'Currency',
  ]
  const lines = [header.map(csvField).join(',')]
  for (const row of rows) {
    const currencies = row.totals.commission.length
      ? row.totals.commission.map((t) => t.currency)
      : ['eur']
    for (const currency of currencies) {
      const of = (list: CurrencyTotal[]) => list.find((t) => t.currency === currency)?.cents ?? 0
      lines.push(
        [
          csvTextField(row.gallerist),
          csvField(row.galleristStatus),
          csvTextField(row.artist),
          csvField(row.current ? 'yes' : 'no'),
          csvField(row.current ? (row.pct === null ? 'no cut set' : row.pct) : ''),
          csvField(row.current && row.since ? row.since.slice(0, 10) : ''),
          csvField(row.current ? (row.originalsPct ?? 'no cut set') : ''),
          csvField(currency !== currencies[0] ? '' : row.totals.prints),
          csvField(currency !== currencies[0] ? '' : row.totals.originals),
          csvField(centsToAmount(of(row.totals.commission))),
          csvField(centsToAmount(of(row.totals.got))),
          csvField(centsToAmount(of(row.totals.kept))),
          csvField(currency.toUpperCase()),
        ].join(','),
      )
    }
  }
  return lines.join('\n') + '\n'
}
