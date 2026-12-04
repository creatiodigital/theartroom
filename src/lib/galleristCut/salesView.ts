/**
 * Pure helpers for Gallerist › Sales and its Home card (docs/gallerist-cut GC5,
 * gallerist-sales*.dc.html, gallerist-home-sales.dc.html), modeled on the studio's Print sales
 * (lib/artistSales/salesView). Client-safe. A row is one ledger entry (./ledger): a cut, or a
 * refund taking a paid cut back (negative). Months are statement months, as the ledger placed
 * them (Europe/Madrid, the month the order was Done): the month the gallerist is paid for.
 *
 * Never the buyer, the sale price or the artist's earnings: a row has none of them.
 */

import type { ArtistSaleEdition } from '@/lib/artistSales/listArtistSales'
import {
  editionNumbersText,
  formatDay,
  formatLongDay,
  type CurrencyTotal,
  type SalesYear,
} from '@/lib/artistSales/salesView'
import { csvField, csvTextField } from '@/lib/csv'

import type { LedgerEntry } from './ledger'
import { addMoney, madridYearMonth } from './panelView'

export type { SalesYear }

export type GalleristSaleRow = {
  /** `cut:item:<id>`, `refund:order:<id>`… */
  key: string
  kind: 'cut' | 'refund'
  artistId: string
  artistName: string
  /** ISO. The print reached its buyer. */
  deliveredAt: string
  /** ISO. The refund, on a refund row. */
  refundedAt: string | null
  /** The statement month (Europe/Madrid). */
  year: number
  month: number
  /** ISO. The statement that paid this cut, or took this refund off; null = still to be paid. */
  paidAt: string | null
  quantity: number
  cutPct: number
  /** The cut; negative on a refund row. */
  cents: number
  currency: string
  artworkTitle: string
  artworkImageUrl: string | null
  edition: ArtistSaleEdition
}

/** A ledger entry as the gallerist's page gets it: no ids of lines, statements or gallerists. */
export function toSaleRow(entry: LedgerEntry): GalleristSaleRow {
  return {
    key: entry.key,
    kind: entry.kind,
    artistId: entry.artistId,
    artistName: entry.artistName,
    deliveredAt: entry.deliveredAt,
    refundedAt: entry.refundedAt,
    year: entry.year,
    month: entry.month,
    paidAt: entry.statement?.paidAt ?? null,
    quantity: entry.quantity,
    cutPct: entry.cutPct,
    cents: entry.cents,
    currency: entry.currency,
    artworkTitle: entry.artworkTitle,
    artworkImageUrl: entry.artworkImageUrl,
    edition: entry.edition,
  }
}

export type YearMonth = { year: number; month: number }

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const monthName = (month: number) => MONTHS[month - 1]

const index = ({ year, month }: YearMonth) => year * 12 + (month - 1)
const nextMonth = ({ year, month }: YearMonth): YearMonth =>
  month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }

/** This month in the gallery's time zone. */
export const madridToday = (now = new Date()): YearMonth => madridYearMonth(now)

/** The years that have a row, newest first, always with the current year (the default). */
export function saleYears(rows: GalleristSaleRow[], currentYear: number): number[] {
  const years = new Set(rows.map((r) => r.year))
  years.add(currentYear)
  return [...years].sort((a, b) => b - a)
}

export const rowsInYear = (rows: GalleristSaleRow[], year: SalesYear) =>
  year === 'all' ? rows : rows.filter((r) => r.year === year)

export const rowsOfArtist = (rows: GalleristSaleRow[], artistId: string) =>
  artistId === 'all' ? rows : rows.filter((r) => r.artistId === artistId)

/** The artists with a row, by name: the Artist filter. */
export function saleArtists(rows: GalleristSaleRow[]): { id: string; name: string }[] {
  const byId = new Map<string, string>()
  for (const r of rows) if (!byId.has(r.artistId)) byId.set(r.artistId, r.artistName)
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}

/** Prints sold: the cut rows (a line of two numbered copies is two). A refund row is money only. */
export const salePrints = (rows: GalleristSaleRow[]): number =>
  rows.reduce((sum, r) => sum + (r.kind === 'cut' ? r.quantity : 0), 0)

/** How many artists those prints are of. */
export const saleArtistCount = (rows: GalleristSaleRow[]): number =>
  new Set(rows.filter((r) => r.kind === 'cut').map((r) => r.artistId)).size

/** What the gallerist earned, per currency (never added together): cuts minus refunds taken back. */
export const saleTotals = (rows: GalleristSaleRow[]): CurrencyTotal[] =>
  rows.reduce<CurrencyTotal[]>((sum, r) => addMoney(sum, r.currency, r.cents), [])

/** "Of 3 of your artists". */
export const ofArtistsLabel = (n: number) => `Of ${n} of your artists`

export type SaleMonth = {
  /** YYYY-MM */
  key: string
  year: number
  month: number
  /** "December 2026" */
  label: string
  rows: GalleristSaleRow[]
  /** Every row paid: the latest statement's day. Otherwise null (to be paid). */
  paidAt: string | null
}

/** Rows by statement month, in the order given (the ledger's newest month first). */
export function salesByMonth(rows: GalleristSaleRow[]): SaleMonth[] {
  const months: SaleMonth[] = []
  for (const row of rows) {
    const key = `${row.year}-${String(row.month).padStart(2, '0')}`
    let month = months.find((m) => m.key === key)
    if (!month) {
      month = {
        key,
        year: row.year,
        month: row.month,
        label: `${monthName(row.month)} ${row.year}`,
        rows: [],
        paidAt: null,
      }
      months.push(month)
    }
    month.rows.push(row)
  }
  for (const m of months) {
    const days = m.rows.map((r) => r.paidAt)
    m.paidAt = days.every((d): d is string => d !== null)
      ? days.reduce((a, b) => (b > a ? b : a))
      : null
  }
  return months
}

/**
 * A month's state, on its header: "Paid 5 Dec"; the open month "so far · to be paid in early
 * January"; a month past but not paid yet, "to be paid in early December".
 */
export function monthStatus(month: SaleMonth, today: YearMonth): string {
  if (month.paidAt) return `Paid ${formatDay(month.paidAt)}`
  const due = `to be paid in early ${monthName(nextMonth(month).month)}`
  return index(month) >= index(today) ? `so far · ${due}` : due
}

export type ToBePaid = {
  totals: CurrencyTotal[]
  /** "December so far, paid in early January" (desktop). */
  caption: string
  /** "Early January" (phone). */
  short: string
}

/**
 * The To be paid card: every row not paid yet, all years. Usually the open month; early in a
 * month, the month before too until The Art Room pays it.
 */
export function toBePaid(rows: GalleristSaleRow[], today: YearMonth): ToBePaid {
  const open = rows.filter((r) => r.paidAt === null)
  const months = [
    ...new Map(open.map((r) => [index(r), { year: r.year, month: r.month }])).values(),
  ].sort((a, b) => index(a) - index(b))
  if (months.length === 0) months.push(today)
  const parts = months.map((m) => {
    const name = index(m) >= index(today) ? `${monthName(m.month)} so far` : monthName(m.month)
    return `${name}, paid in early ${monthName(nextMonth(m).month)}`
  })
  return {
    totals: saleTotals(open),
    caption: parts.join(' · '),
    short: `Early ${monthName(nextMonth(months[0]).month)}`,
  }
}

/** A refund row's line: "refunded 9 Dec · taken off your December payment". */
export function refundText(row: GalleristSaleRow): string {
  const day = row.refundedAt ? ` ${formatDay(row.refundedAt)}` : ''
  return `refunded${day} · taken off your ${monthName(row.month)} payment`
}

/** The Home card's figures (gallerist-home-sales.dc.html); null before the first sale. */
export type HomeSales = {
  /** ISO. The last print delivered. */
  lastDeliveredAt: string
  year: number
  /** This year's earnings, per currency, and prints. */
  totals: CurrencyTotal[]
  prints: number
}

export function homeSales(rows: GalleristSaleRow[], year: number): HomeSales | null {
  const cuts = rows.filter((r) => r.kind === 'cut')
  if (cuts.length === 0) return null
  const last = cuts.reduce((a, b) => (b.deliveredAt > a.deliveredAt ? b : a))
  const thisYear = rowsInYear(rows, year)
  return {
    lastDeliveredAt: last.deliveredAt,
    year,
    totals: saleTotals(thisYear),
    prints: salePrints(thisYear),
  }
}

/** The Home card's line: "Your cut on prints of your artists. Last print delivered on 3 December." */
export function homeSalesText(sales: HomeSales | null): string {
  if (!sales) return 'Your cut on every print of your artists will be listed here.'
  const otherYear = new Date(sales.lastDeliveredAt).getFullYear() !== sales.year
  return `Your cut on prints of your artists. Last print delivered on ${formatLongDay(sales.lastDeliveredAt, otherYear)}.`
}

const CSV_HEADERS = [
  'Delivered',
  'Artwork',
  'Artist',
  'Edition type',
  'Variant',
  'Number',
  'Edition size',
  'Cut %',
  'Earned',
  'Currency',
  'Statement month',
  'Paid on',
]

const pad2 = (n: number) => String(n).padStart(2, '0')

/** YYYY-MM-DD in the viewer's time zone: the calendar day the page shows. */
function localDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * The CSV (GC5): the columns the page shows, no buyer, sale price or artist's earnings. A refund
 * is its own row with a negative amount. RFC 4180 with CRLF and a UTF-8 BOM, as the studio's.
 */
export function galleristSalesToCsv(rows: GalleristSaleRow[]): string {
  const lines = [CSV_HEADERS.map(csvField).join(',')]
  for (const row of rows) {
    const limited = row.edition.kind === 'limited' ? row.edition : null
    lines.push(
      [
        csvField(localDate(row.deliveredAt)),
        csvTextField(row.artworkTitle),
        csvTextField(row.artistName),
        csvField(limited ? 'Limited' : 'Open'),
        csvTextField(limited?.variantName ?? ''),
        csvField(limited ? editionNumbersText(limited.numbers) : ''),
        csvField(limited ? String(limited.editionSize) : ''),
        csvField(String(row.cutPct)),
        csvField((row.cents / 100).toFixed(2)),
        csvField(row.currency.toUpperCase()),
        csvField(`${row.year}-${pad2(row.month)}`),
        csvField(row.paidAt ? localDate(row.paidAt) : ''),
      ].join(','),
    )
  }
  return '﻿' + lines.join('\r\n')
}

/** "gallerist-sales-2026.csv", "gallerist-sales-all-years.csv". */
export const galleristSalesCsvFilename = (year: SalesYear): string =>
  `gallerist-sales-${year === 'all' ? 'all-years' : year}.csv`
