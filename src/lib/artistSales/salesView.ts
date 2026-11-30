/**
 * Pure helpers for the studio's Print sales page (docs/artist-sales/README.md, S1): the year
 * filter, month groups, totals and the CSV. Dates read in the viewer's time zone, so a row sits in
 * the same month and year it shows.
 */

import { csvField, csvTextField } from '@/lib/csv'
import { formatMoneyCents } from '@/lib/money'

import type { ArtistSaleRow } from './listArtistSales'

/** A calendar year, or every year. */
export type SalesYear = number | 'all'

export const yearOf = (iso: string): number => new Date(iso).getFullYear()

/** The years that have a sale, newest first, always with the current year (the default). */
export function salesYears(rows: ArtistSaleRow[], currentYear: number): number[] {
  const years = new Set(rows.map((r) => yearOf(r.deliveredAt)))
  years.add(currentYear)
  return [...years].sort((a, b) => b - a)
}

export function rowsInYear(rows: ArtistSaleRow[], year: SalesYear): ArtistSaleRow[] {
  return year === 'all' ? rows : rows.filter((r) => yearOf(r.deliveredAt) === year)
}

/** Prints, not lines: a line of two numbered copies is two prints. */
export const printCount = (rows: ArtistSaleRow[]): number =>
  rows.reduce((sum, r) => sum + r.quantity, 0)

export const printsLabel = (n: number): string => (n === 1 ? '1 print' : `${n} prints`)

export type CurrencyTotal = { currency: string; cents: number }

/** One total per currency, never added together; euros first. */
export function totalsByCurrency(rows: ArtistSaleRow[]): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const r of rows) {
    const currency = r.currency.toLowerCase()
    totals.set(currency, (totals.get(currency) ?? 0) + r.earnedCents)
  }
  return [...totals]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((a, b) =>
      a.currency === 'eur' ? -1 : b.currency === 'eur' ? 1 : a.currency.localeCompare(b.currency),
    )
}

/** "€798.00"; "€798.00 · USD 40.00" with two currencies; "€0.00" with none. */
export function formatTotals(totals: CurrencyTotal[]): string {
  if (totals.length === 0) return formatMoneyCents(0, 'eur')
  return totals.map((t) => formatMoneyCents(t.cents, t.currency)).join(' · ')
}

export type SalesMonth = {
  /** YYYY-MM */
  key: string
  /** "November 2026" */
  label: string
  rows: ArtistSaleRow[]
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Rows by month of delivery, in the order given (the query's newest first). */
export function salesByMonth(rows: ArtistSaleRow[]): SalesMonth[] {
  const months: SalesMonth[] = []
  for (const row of rows) {
    const d = new Date(row.deliveredAt)
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
    let month = months.find((m) => m.key === key)
    if (!month) {
      month = {
        key,
        label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        rows: [],
      }
      months.push(month)
    }
    month.rows.push(row)
  }
  return months
}

/** "12 Nov"; "12 Nov 2025" when asked (a payout in another year than its delivery). */
export function formatDay(iso: string, withYear = false): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

/** "12 November"; "12 November 2025" when asked (the studio home's Sales card). */
export function formatLongDay(iso: string, withYear = false): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

/** "Paid 26 Nov"; the year joins when the payout fell in another year than the delivery. */
export function paidLabel(row: ArtistSaleRow): string {
  return `Paid ${formatDay(row.paidOutAt, yearOf(row.paidOutAt) !== yearOf(row.deliveredAt))}`
}

/** "29" or "29, 30": every numbered copy of the line. */
export const editionNumbersText = (numbers: number[]): string => numbers.join(', ')

const CSV_HEADERS = [
  'Delivered',
  'Artwork',
  'Edition type',
  'Variant',
  'Number',
  'Edition size',
  'Earned',
  'Currency',
  'Paid on',
]

/** YYYY-MM-DD in the viewer's time zone: the calendar day the page shows. */
function localDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * RFC 4180 with CRLF, as the admin exports; the artwork title is text someone typed. Opens with a
 * UTF-8 BOM: without it Excel reads the file as Latin-1 and garbles accented titles.
 */
export function salesToCsv(rows: ArtistSaleRow[]): string {
  const lines = [CSV_HEADERS.map(csvField).join(',')]
  for (const row of rows) {
    const limited = row.edition.kind === 'limited' ? row.edition : null
    lines.push(
      [
        csvField(localDate(row.deliveredAt)),
        csvTextField(row.artworkTitle),
        csvField(limited ? 'Limited' : 'Open'),
        csvTextField(limited?.variantName ?? ''),
        csvField(limited ? editionNumbersText(limited.numbers) : ''),
        csvField(limited ? String(limited.editionSize) : ''),
        csvField((row.earnedCents / 100).toFixed(2)),
        csvField(row.currency.toUpperCase()),
        csvField(localDate(row.paidOutAt)),
      ].join(','),
    )
  }
  return '\uFEFF' + lines.join('\r\n')
}

/** "print-sales-2026.csv", "print-sales-all-years.csv". */
export const salesCsvFilename = (year: SalesYear): string =>
  `print-sales-${year === 'all' ? 'all-years' : year}.csv`
