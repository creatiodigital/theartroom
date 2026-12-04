/**
 * Payouts › Gallerists, pure (docs/gallerist-cut GC4, admin-gallerist-payouts.dc.html): the
 * statements' types, the Mark paid choices and checks, the callout line and the CSV. Client-safe,
 * so the page, the API and the specs say the same.
 */

import { formatTotals } from '@/lib/artistSales/salesView'
import { csvField, csvTextField } from '@/lib/csv'
import { formatMoneyCents } from '@/lib/money'

import { monthName, type GalleristSaleRow } from './salesView'

/** How the admin paid (the dialog's Method); the row shows the short name. */
export const PAY_METHODS = [
  { id: 'sepa', label: 'SEPA transfer', short: 'SEPA' },
  { id: 'wise', label: 'Wise', short: 'Wise' },
  { id: 'paypal', label: 'PayPal', short: 'PayPal' },
  { id: 'other', label: 'Other', short: 'Other' },
] as const

export type PayMethod = (typeof PAY_METHODS)[number]['id']

export const methodLabel = (id: string) => PAY_METHODS.find((m) => m.id === id)?.label ?? id
export const methodShort = (id: string) => PAY_METHODS.find((m) => m.id === id)?.short ?? id

/**
 * to-pay: a closed month with cuts to pay; paid: recorded with Mark paid; nothing: its cuts add up
 * to €0.00 (0 % cuts); negative: refunds taken back are larger than its cuts (Q-GC4: not payable
 * until the owner decides).
 */
export type StatementStatus = 'to-pay' | 'paid' | 'nothing' | 'negative'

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
  /** Prints whose cuts it pays (refund rows are money only). */
  prints: number
  /** Cuts minus refunds taken back. */
  totalCents: number
  /** The artists whose prints it covers, by name. */
  artists: string[]
  status: StatementStatus
  paid: StatementPaid | null
  /** Its lines, as the gallerist's Sales page shows them. */
  rows: GalleristSaleRow[]
}

/** "November 2026". */
export const statementMonth = (s: { year: number; month: number }) =>
  `${monthName(s.month)} ${s.year}`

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

/** The totals row: per currency, never added together. */
export function statementTotals(rows: StatementRow[]): string {
  const totals = new Map<string, number>()
  for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.totalCents)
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
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.paidOn.trim())
  const paidAt = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
    : null
  if (!match || !paidAt || paidAt.toISOString().slice(0, 10) !== input.paidOn.trim()) {
    return { ok: false, error: 'Enter the day you paid.' }
  }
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
  'Cuts',
  'Currency',
  'Status',
  'Paid on',
  'Method',
  'Reference',
  'Invoice number',
]

const STATUS_TEXT: Record<StatementStatus, string> = {
  'to-pay': 'To pay',
  paid: 'Paid',
  nothing: 'Nothing to pay',
  negative: 'Refunds above cuts',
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
        csvField(String(r.prints)),
        csvField((r.totalCents / 100).toFixed(2)),
        csvField(r.currency.toUpperCase()),
        csvField(STATUS_TEXT[r.status]),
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

/** "gallerist-statement-maria-lopez-2026-11.csv": one statement's lines. */
export const statementCsvFilename = (s: StatementRow) =>
  `gallerist-statement-${s.gallerist.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${s.year}-${String(s.month).padStart(2, '0')}.csv`
