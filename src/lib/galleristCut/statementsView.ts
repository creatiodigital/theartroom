/**
 * Payouts › Gallerists, pure (docs/gallerist-cut GC4, admin-gallerist-payouts.dc.html): the
 * statements' types, the Mark paid and Settle choices and checks, the callout line and the CSV.
 * Client-safe, so the page, the API and the specs say the same.
 */

import { formatTotals } from '@/lib/artistSales/salesView'
import { csvField, csvTextField } from '@/lib/csv'
import { formatMoneyCents } from '@/lib/money'

import type { MonthStatus, YearMonth } from './monthStates'
import { galleristSalesToCsv, monthLabel, monthName, type GalleristSaleRow } from './salesView'
import type { SoldCount } from './soldCount'

/** How the admin paid (the dialog's Method); the row shows the short name. */
export const PAY_METHODS = [
  { id: 'sepa', label: 'SEPA transfer', short: 'SEPA' },
  { id: 'wise', label: 'Wise', short: 'Wise' },
  { id: 'paypal', label: 'PayPal', short: 'PayPal' },
  { id: 'other', label: 'Other', short: 'Other' },
] as const

export type PayMethod = (typeof PAY_METHODS)[number]['id']

/** Settle… records this method (./ledger's SETTLED_METHOD): not a way to pay, so not listed. */
const SETTLED = { id: 'settled', label: 'Settled by hand', short: 'Settled' } as const

const methodOf = (id: string) =>
  PAY_METHODS.find((m) => m.id === id) ?? (id === SETTLED.id ? SETTLED : null)
export const methodLabel = (id: string) => methodOf(id)?.label ?? id
export const methodShort = (id: string) => methodOf(id)?.short ?? id

/**
 * A statement's month state (./monthStates, Q-GC4): to-pay, a closed month above zero; paid,
 * recorded with Mark paid; settled, a deactivated gallerist's balance settled by hand (Settle…);
 * carried, a closed month at €0.00 or below, carried into a later month; open, the current month
 * (listed only for a deactivated gallerist, where Settle… may sit).
 */
export type StatementStatus = MonthStatus

export type StatementPaid = {
  paidAt: string
  method: string
  reference: string | null
  invoiceNumber: string | null
  recordedByName: string
}

export type StatementRow = {
  /** `<galleristId>:<year>-<month>:<currency>` */
  key: string
  gallerist: {
    id: string
    name: string
    firstName: string
    email: string | null
    imageUrl: string | null
  }
  year: number
  month: number
  currency: string
  /** What sold on its own rows (refund rows are money only). */
  sold: SoldCount
  /** Cuts minus refunds taken back, with the carry it starts with: the statement's amount. */
  totalCents: number
  /** The artists whose prints it covers, by name. */
  artists: string[]
  status: StatementStatus
  /** The carry it starts with: "Carried from November −€12.00". */
  carriedIn: { from: YearMonth; cents: number } | null
  /** A carried month: the month its total went on to. */
  carriedTo: YearMonth | null
  paid: StatementPaid | null
  /** Its own lines, as the gallerist's Sales page shows them (the carry is `carriedIn`). */
  rows: GalleristSaleRow[]
  /**
   * Settle… (Q-GC4): on a deactivated gallerist's latest row, when what's unpaid in this currency
   * is below zero. The amount is that balance.
   */
  settle: { balanceCents: number } | null
}

/** "November 2026". */
export const statementMonth = (s: { year: number; month: number }) =>
  `${monthName(s.month)} ${s.year}`

/** "Carried from November", "Carried from December 2025": the carry line. */
export const carriedFromLabel = (row: StatementRow) =>
  row.carriedIn ? `Carried from ${monthLabel(row.carriedIn.from, row.year)}` : ''

/** "Carried to December" on a carried row, with the year when it isn't the row's. */
export const carriedToLabel = (row: StatementRow) =>
  `Carried to ${row.carriedTo ? monthLabel(row.carriedTo, row.year) : 'the next month'}`

/** Why a carried month wasn't payable: "Refunds above cuts" (below zero), "Nothing to pay" (€0.00). */
export const carriedReason = (row: StatementRow): string | null =>
  row.totalCents < 0 ? 'Refunds above cuts' : row.totalCents === 0 ? 'Nothing to pay' : null

/** "Lucía Ferrer", "Lucía Ferrer and Tomás Rivera", "Lucía Ferrer, Tomás Rivera and Ana Kowalski". */
export const nameList = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * The amber callout over the list: "2 November statements are ready to pay:" + "Maria López €104.70,
 * Jorge Martín €61.50."; months named only when they're all the same one. Null when none is.
 */
export function readyToPay(rows: StatementRow[]): { title: string; text: string } | null {
  const due = rows.filter((r) => r.status === 'to-pay')
  if (due.length === 0) return null
  const months = new Set(due.map((r) => `${r.year}-${r.month}`))
  const month = months.size === 1 ? `${monthName(due[0].month)} ` : ''
  return {
    title:
      due.length === 1
        ? `1 ${month}statement is ready to pay:`
        : `${due.length} ${month}statements are ready to pay:`,
    text: `${due
      .map((r) => `${r.gallerist.name} ${formatMoneyCents(r.totalCents, r.currency)}`)
      .join(', ')}.`,
  }
}

/**
 * The totals row: per currency, never added together. A carried month's amount is left out: it's
 * in the month it carried into, so it would count twice.
 */
export function statementTotals(rows: StatementRow[]): string {
  const totals = new Map<string, number>()
  for (const r of rows) {
    if (r.status === 'carried') continue
    totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.totalCents)
  }
  return formatTotals(
    [...totals]
      .map(([currency, cents]) => ({ currency, cents }))
      .sort((a, b) =>
        a.currency === 'eur' ? -1 : b.currency === 'eur' ? 1 : a.currency.localeCompare(b.currency),
      ),
  )
}

// ── Mark paid ──

export const MAX_TEXT = 100

export type MarkPaidInput = {
  method: string
  /** YYYY-MM-DD */
  paidOn: string
  reference: string
  invoiceNumber: string
}

export type MarkPaidChecked =
  | {
      ok: true
      method: PayMethod
      paidAt: Date
      reference: string | null
      invoiceNumber: string | null
    }
  | { ok: false; error: string }

/** A YYYY-MM-DD day at noon UTC, so it reads as the same day everywhere in Europe; null if none. */
function noonOf(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim())
  if (!match) return null
  const at = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
  return at.toISOString().slice(0, 10) === day.trim() ? at : null
}

/**
 * The dialog's fields, checked on submit (and again on the server): a known method, a real day
 * not after today and not before the statement's month, optional texts of at most 100 characters.
 * The day is kept at noon UTC, so it reads as the same day everywhere in Europe.
 */
export function checkMarkPaid(
  input: MarkPaidInput,
  statement: { year: number; month: number },
  today: string,
): MarkPaidChecked {
  const method = PAY_METHODS.find((m) => m.id === input.method)?.id
  if (!method) return { ok: false, error: 'Choose how you paid.' }
  const paidAt = noonOf(input.paidOn)
  if (!paidAt) return { ok: false, error: 'Enter the day you paid.' }
  const first = `${statement.year}-${String(statement.month).padStart(2, '0')}-01`
  if (input.paidOn.trim() > today || input.paidOn.trim() < first) {
    return { ok: false, error: 'Enter a day from the statement’s month to today.' }
  }
  const text = (value: string) => value.trim().slice(0, MAX_TEXT) || null
  if (input.reference.trim().length > MAX_TEXT || input.invoiceNumber.trim().length > MAX_TEXT) {
    return {
      ok: false,
      error: `Keep the reference and invoice number under ${MAX_TEXT} characters.`,
    }
  }
  return {
    ok: true,
    method,
    paidAt,
    reference: text(input.reference),
    invoiceNumber: text(input.invoiceNumber),
  }
}

// ── Settle… (Q-GC4) ──

export const MAX_NOTE = 500

export type SettleInput = {
  /** YYYY-MM-DD */
  settledOn: string
  note: string
}

export type SettleChecked =
  | { ok: true; settledAt: Date; note: string }
  | { ok: false; error: string }

/**
 * Settle…'s fields, checked on submit and again on the server: a real day not after today, and a
 * note (required, at most 500 characters): how the admin settled it, case by case (owner).
 */
export function checkSettle(input: SettleInput, today: string): SettleChecked {
  const settledAt = noonOf(input.settledOn)
  if (!settledAt) return { ok: false, error: 'Enter the day you settled it.' }
  if (input.settledOn.trim() > today) return { ok: false, error: 'Enter a day up to today.' }
  const note = input.note.trim()
  if (!note) return { ok: false, error: 'Add a note: how you settled it.' }
  if (note.length > MAX_NOTE) {
    return { ok: false, error: `Keep the note under ${MAX_NOTE} characters.` }
  }
  return { ok: true, settledAt, note }
}

/** YYYY-MM-DD of today in the gallery's time zone: the Paid on field's default and limit. */
export function madridDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

// ── CSV ──

const CSV_HEADERS = [
  'Month',
  'Gallerist',
  'Email',
  'Prints',
  'Originals',
  'Cuts',
  'Currency',
  'Status',
  'Paid on',
  'Method',
  'Reference',
  'Invoice number',
]

/** The Status column in words, as the CSV writes it. */
export function statusText(row: StatementRow): string {
  switch (row.status) {
    case 'to-pay':
      return 'To pay'
    case 'paid':
      return 'Paid'
    case 'settled':
      return 'Settled'
    case 'open':
      return 'Open'
    case 'carried':
      return carriedToLabel(row)
  }
}

/** The list as shown, one row per statement. RFC 4180 with CRLF and a UTF-8 BOM. */
export function statementsToCsv(rows: StatementRow[]): string {
  const lines = [CSV_HEADERS.map(csvField).join(',')]
  for (const r of rows) {
    lines.push(
      [
        csvField(`${r.year}-${String(r.month).padStart(2, '0')}`),
        csvTextField(r.gallerist.name),
        csvTextField(r.gallerist.email ?? ''),
        csvField(String(r.sold.prints)),
        csvField(String(r.sold.originals)),
        csvField((r.totalCents / 100).toFixed(2)),
        csvField(r.currency.toUpperCase()),
        csvTextField(statusText(r)),
        csvField(r.paid ? r.paid.paidAt.slice(0, 10) : ''),
        csvField(r.paid ? methodLabel(r.paid.method) : ''),
        csvTextField(r.paid?.reference ?? ''),
        csvTextField(r.paid?.invoiceNumber ?? ''),
      ].join(','),
    )
  }
  return '﻿' + lines.join('\r\n')
}

/** "gallerist-statements-2026.csv", "gallerist-statements-all-years.csv". */
export const statementsCsvFilename = (year: number | 'all') =>
  `gallerist-statements-${year === 'all' ? 'all-years' : year}.csv`

/** One statement's lines in the gallerist's columns, its carry first, so it adds up to its total. */
export const statementToCsv = (row: StatementRow): string =>
  galleristSalesToCsv(
    row.rows,
    row.carriedIn
      ? [
          {
            label: carriedFromLabel(row),
            cents: row.carriedIn.cents,
            currency: row.currency,
            year: row.year,
            month: row.month,
          },
        ]
      : [],
    row.paid?.paidAt ?? null,
  )

/** "gallerist-statement-maria-lopez-2026-11.csv": one statement's lines. */
export const statementCsvFilename = (s: StatementRow) =>
  `gallerist-statement-${s.gallerist.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${s.year}-${String(s.month).padStart(2, '0')}.csv`
