/**
 * Pure helpers for Gallerist › Sales and its Home card (docs/gallerist-cut GC5,
 * gallerist-sales*.dc.html, gallerist-home-sales.dc.html), modeled on the studio's Print sales
 * (lib/artistSales/salesView). Client-safe. A row is one ledger entry (./ledger): a cut, or a
 * refund taking a paid cut back (negative). Months are display months, as the ledger placed them
 * (Europe/Madrid, the month the order was Done): the month the gallerist is paid for, unless the
 * month carried into a later one (Q-GC4, ./monthStates), whose state the page reads.
 *
 * Never the buyer; of a print, neither the sale price nor the artist's earnings. An original's whole
 * split is open to its gallerist (`split`; docs/unique-sales, owner 2026-12-13).
 */

import {
  editionNumbersText,
  formatDay,
  formatLongDay,
  type CurrencyTotal,
  type SalesYear,
} from '@/lib/artistSales/salesView'
import { csvField, csvTextField } from '@/lib/csv'

import type { LedgerEntry, SoldEdition } from './ledger'
import { monthIndex, type MonthState, type RowPaid, type YearMonth } from './monthStates'
import type { OriginalSplit } from './originalCuts'
import { addMoney, madridYearMonth } from './panelView'
import type { SoldCount } from './soldCount'

export type { SalesYear, YearMonth }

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
  /** The line was refunded since (Q-GC5: a refunded print isn't counted as sold in the year). */
  refunded: boolean
  /** The display month (Europe/Madrid). */
  year: number
  month: number
  /** The statement that paid this cut, or took this refund off; null = still to be paid. */
  paid: RowPaid | null
  quantity: number
  cutPct: number
  /** The cut; negative on a refund row. */
  cents: number
  currency: string
  artworkTitle: string
  artworkImageUrl: string | null
  edition: SoldEdition
  /** An original's price, commission and the artist's share; null on a print. */
  split: OriginalSplit | null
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
    refunded: entry.refunded,
    year: entry.year,
    month: entry.month,
    paid: entry.paid,
    quantity: entry.quantity,
    cutPct: entry.cutPct,
    cents: entry.cents,
    currency: entry.currency,
    artworkTitle: entry.artworkTitle,
    artworkImageUrl: entry.artworkImageUrl,
    edition: entry.edition,
    split: entry.split,
  }
}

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

const index = monthIndex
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

/**
 * The prints and the originals on a month's rows: the cut rows (a line of two numbered copies is two). A refund row
 * is money only. Month headers and the statements' Prints (Q-GC5: the month rows stay as built).
 */
export const saleCount = (rows: GalleristSaleRow[]): SoldCount =>
  rows.reduce(
    (sum, r) => {
      if (r.kind !== 'cut') return sum
      return r.edition.kind === 'original'
        ? { ...sum, originals: sum.originals + r.quantity }
        : { ...sum, prints: sum.prints + r.quantity }
    },
    { prints: 0, originals: 0 },
  )

/**
 * What sold in a year (the first card, the Home card): the cut rows less the ones
 * refunded since (Q-GC5, owner 2026-12-04), so the yearly count isn't overstated.
 */
export const soldCount = (rows: GalleristSaleRow[]): SoldCount =>
  saleCount(rows.filter((r) => !r.refunded))

/** How many artists those are of. */
export const saleArtistCount = (rows: GalleristSaleRow[]): number =>
  new Set(rows.filter((r) => r.kind === 'cut' && !r.refunded).map((r) => r.artistId)).size

/** What the gallerist earned, per currency (never added together): cuts minus refunds taken back. */
export const saleTotals = (rows: GalleristSaleRow[]): CurrencyTotal[] =>
  rows.reduce<CurrencyTotal[]>((sum, r) => addMoney(sum, r.currency, r.cents), [])

/** "Of 3 of your artists". */
export const ofArtistsLabel = (n: number) => `Of ${n} of your artists`

/** "November", or "November 2025" when it isn't `year`. */
export const monthLabel = (m: YearMonth, year: number) =>
  m.year === year ? monthName(m.month) : `${monthName(m.month)} ${m.year}`

/** The row a carry gets at the top of a month: "Carried from November" (Q-GC4). */
export type SaleCarry = {
  key: string
  /** "Carried from November", "Carried from December 2025". */
  label: string
  cents: number
  currency: string
}

export type SaleMonthStatus = {
  /**
   * "Paid 5 Dec", "carried to December", "so far · to be paid in early January"; below zero, "so
   * far · comes off your next cuts".
   */
  text: string
  /** paid and settled draw a tag; the rest is plain text. */
  tag: 'paid' | 'settled' | null
}

export type SaleMonth = {
  /** YYYY-MM */
  key: string
  year: number
  month: number
  /** "December 2026" */
  label: string
  rows: GalleristSaleRow[]
  /** The carry it starts with; none with the artist filter on. */
  carries: SaleCarry[]
  /** The header's amount: the month's total with its carry; the shown rows with a filter on. */
  totals: CurrencyTotal[]
  status: SaleMonthStatus
  /** The payment its rows go into: itself, or where its carry ended up. */
  paymentMonth: YearMonth
}

/** An open month below zero: refunds larger than its cuts so far. */
const COMES_OFF = 'comes off your next cuts'

/** A state's line on the month header. */
export function stateStatus<R extends GalleristSaleRow>(
  state: MonthState<R>,
  today: YearMonth,
): SaleMonthStatus {
  if (state.status === 'paid' && state.paidAt) {
    return { text: `Paid ${formatDay(state.paidAt)}`, tag: 'paid' }
  }
  if (state.status === 'settled' && state.paidAt) {
    return { text: `Settled ${formatDay(state.paidAt)}`, tag: 'settled' }
  }
  if (state.status === 'carried') {
    const to = state.carriedTo ? monthLabel(state.carriedTo, state.year) : 'the next month'
    return { text: `carried to ${to}`, tag: null }
  }
  // Below zero, nothing is paid and nothing is asked back: it waits for the next cuts (Q-GC4).
  const due =
    state.total < 0 ? COMES_OFF : `to be paid in early ${monthName(nextMonth(state).month)}`
  return { text: index(state) >= index(today) ? `so far · ${due}` : due, tag: null }
}

/** Where a carried month's rows end up paid: along its carries to the month that isn't carried. */
function paymentMonthOf<R extends GalleristSaleRow>(
  state: MonthState<R>,
  states: MonthState<R>[],
): YearMonth {
  let at: MonthState<R> | undefined = state
  for (let hops = 0; at?.status === 'carried' && at.carriedTo && hops < 600; hops += 1) {
    const to: YearMonth = at.carriedTo
    const next = states.find(
      (s) => s.currency === at!.currency && s.year === to.year && s.month === to.month,
    )
    if (!next) return to
    at = next
  }
  return at ? { year: at.year, month: at.month } : state
}

/**
 * The page's months, newest first (Q-GC4): `shown` are the rows in view (year, artist filter);
 * `states` the gallerist's month states from ALL their rows (./monthStates), so a month's status
 * never depends on a filter. Without a filter, a month that took in a carry starts with "Carried
 * from November" and its amount is its total with the carry; a month holding only a carry (the
 * current one) is listed too. With the artist filter on: no carry rows, and the amount is the sum
 * of the shown rows.
 */
export function salesByMonth(
  shown: GalleristSaleRow[],
  states: MonthState<GalleristSaleRow>[],
  today: YearMonth,
  options: { year: SalesYear; filtered: boolean },
): SaleMonth[] {
  const keyOf = (m: YearMonth) => `${m.year}-${String(m.month).padStart(2, '0')}`
  const statesAt = new Map<string, MonthState<GalleristSaleRow>[]>()
  for (const state of states) {
    const key = keyOf(state)
    statesAt.set(key, [...(statesAt.get(key) ?? []), state])
  }

  const months = new Map<string, YearMonth>()
  for (const row of shown) months.set(keyOf(row), { year: row.year, month: row.month })
  if (!options.filtered) {
    for (const state of states) {
      const inYear = options.year === 'all' || state.year === options.year
      if (inYear && state.rows.length === 0 && state.carriedIn) months.set(keyOf(state), state)
    }
  }

  return [...months.entries()]
    .sort(([, a], [, b]) => index(b) - index(a))
    .map(([key, m]) => {
      const here = statesAt.get(key) ?? []
      const rows = shown.filter((r) => r.year === m.year && r.month === m.month)
      const carries: SaleCarry[] = options.filtered
        ? []
        : here
            .filter((s) => s.carriedIn)
            .map((s) => ({
              key: `carry:${s.currency}:${key}`,
              label: `Carried from ${monthLabel(s.carriedIn!.from, m.year)}`,
              cents: s.carriedIn!.cents,
              currency: s.currency,
            }))
      const totals = options.filtered
        ? saleTotals(rows)
        : here.reduce<CurrencyTotal[]>((sum, s) => addMoney(sum, s.currency, s.total), [])
      // Every row's month has a state (they come from all the rows); one per currency.
      const statuses = here.map((s) => stateStatus(s, today))
      const tag =
        statuses.length > 0 && statuses.every((s) => s.tag === statuses[0].tag)
          ? statuses[0].tag
          : null
      return {
        key,
        year: m.year,
        month: m.month,
        label: `${monthName(m.month)} ${m.year}`,
        rows,
        carries,
        totals,
        status: { text: [...new Set(statuses.map((s) => s.text))].join(' · '), tag },
        paymentMonth: here[0] ? paymentMonthOf(here[0], states) : m,
      }
    })
}

export type ToBePaid = {
  totals: CurrencyTotal[]
  /** "December so far, paid in early January" (desktop); below zero, "December so far, comes off your next cuts". */
  caption: string
  /** "Early January" (phone); below zero, "Off your next cuts". */
  short: string
}

/**
 * The To be paid card: the totals of the months To pay and the open one (a carry included).
 * Usually the open month; early in a month, the month before too until The Art Room pays it.
 */
export function toBePaid(states: MonthState<GalleristSaleRow>[], today: YearMonth): ToBePaid {
  const due = states.filter((s) => s.status === 'to-pay' || s.status === 'open')
  const months = [
    ...new Map(due.map((s) => [index(s), { year: s.year, month: s.month }])).values(),
  ].sort((a, b) => index(a) - index(b))
  if (months.length === 0) months.push(today)
  const below = (m: YearMonth) => {
    const here = due.filter((s) => index(s) === index(m))
    return here.length > 0 && here.every((s) => s.total < 0)
  }
  const parts = months.map((m) => {
    const name = index(m) >= index(today) ? `${monthName(m.month)} so far` : monthName(m.month)
    return below(m)
      ? `${name}, ${COMES_OFF}`
      : `${name}, paid in early ${monthName(nextMonth(m).month)}`
  })
  return {
    totals: due.reduce<CurrencyTotal[]>((sum, s) => addMoney(sum, s.currency, s.total), []),
    caption: parts.join(' · '),
    short: below(months[0])
      ? 'Off your next cuts'
      : `Early ${monthName(nextMonth(months[0]).month)}`,
  }
}

/**
 * A refund row's line: "refunded 9 Dec · taken off your December payment". `paymentMonth` is the
 * payment it goes into when not paid yet (its month's, or where that month carried to).
 */
export function refundText(row: GalleristSaleRow, paymentMonth: YearMonth = row): string {
  const day = row.refundedAt ? ` ${formatDay(row.refundedAt)}` : ''
  const into = row.paid ?? paymentMonth
  return `refunded${day} · taken off your ${monthLabel(into, row.year)} payment`
}

/** The Home card's figures (gallerist-home-sales.dc.html); null before the first sale. */
export type HomeSales = {
  /** ISO. The last one delivered. */
  lastDeliveredAt: string
  year: number
  /** This year's earnings, per currency, and what sold. */
  totals: CurrencyTotal[]
  sold: SoldCount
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
    // Q-GC5: as the Prints sold card, without prints refunded since.
    sold: soldCount(thisYear),
  }
}

/** The Home card's line: "Your cut on your artists' sales. The last one was delivered on 3 December." */
export function homeSalesText(sales: HomeSales | null): string {
  if (!sales) return 'Your cut on every sale of your artists will be listed here.'
  const otherYear = new Date(sales.lastDeliveredAt).getFullYear() !== sales.year
  return `Your cut on your artists’ sales. The last one was delivered on ${formatLongDay(sales.lastDeliveredAt, otherYear)}.`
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

/** A carry line in a statement's CSV (Q-GC4), so its total is the statement's. */
export type CsvCarry = {
  label: string
  cents: number
  currency: string
  year: number
  month: number
}

/**
 * The CSV (GC5): the columns the page shows, no buyer, sale price or artist's earnings. A refund
 * is its own row with a negative amount. The gallerist's own CSV has the real rows only; a
 * statement's CSV (Payouts › Gallerists) starts with its carry. Statement month: the statement
 * that paid the row, else its month. RFC 4180 with CRLF and a UTF-8 BOM, as the studio's.
 */
export function galleristSalesToCsv(
  rows: GalleristSaleRow[],
  carries: CsvCarry[] = [],
  paidAt: string | null = null,
): string {
  const lines = [CSV_HEADERS.map(csvField).join(',')]
  for (const carry of carries) {
    lines.push(
      [
        csvField(''),
        csvTextField(carry.label),
        ...['', '', '', '', '', ''].map(csvField),
        csvField((carry.cents / 100).toFixed(2)),
        csvField(carry.currency.toUpperCase()),
        csvField(`${carry.year}-${pad2(carry.month)}`),
        csvField(paidAt ? localDate(paidAt) : ''),
      ].join(','),
    )
  }
  for (const row of rows) {
    const limited = row.edition.kind === 'limited' ? row.edition : null
    lines.push(
      [
        csvField(localDate(row.deliveredAt)),
        csvTextField(row.artworkTitle),
        csvTextField(row.artistName),
        csvField(limited ? 'Limited' : row.edition.kind === 'original' ? 'Original' : 'Open'),
        csvTextField(limited?.variantName ?? ''),
        csvField(limited ? editionNumbersText(limited.numbers) : ''),
        csvField(limited ? String(limited.editionSize) : ''),
        csvField(String(row.cutPct)),
        csvField((row.cents / 100).toFixed(2)),
        csvField(row.currency.toUpperCase()),
        csvField(`${(row.paid ?? row).year}-${pad2((row.paid ?? row).month)}`),
        csvField(row.paid ? localDate(row.paid.paidAt) : ''),
      ].join(','),
    )
  }
  return '﻿' + lines.join('\r\n')
}

/** "gallerist-sales-2026.csv", "gallerist-sales-all-years.csv". */
export const galleristSalesCsvFilename = (year: SalesYear): string =>
  `gallerist-sales-${year === 'all' ? 'all-years' : year}.csv`
