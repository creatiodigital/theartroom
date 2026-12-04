import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { sendStatementPaidEmail } from '@/lib/emails/galleristEmails'
import { formatMoneyCents } from '@/lib/money'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { loadCutLedger, type LedgerEntry } from './ledger'
import { madridToday, monthName, salePrints, toSaleRow } from './salesView'
import {
  checkMarkPaid,
  madridDate,
  methodLabel,
  statementMonth,
  type MarkPaidInput,
  type StatementRow,
  type StatementStatus,
} from './statementsView'

/**
 * Payouts › Gallerists (docs/gallerist-cut GC4; decisions 12, 13, 16): each gallerist's monthly
 * statements from the cut ledger (./ledger), the one the gallerist's Sales page reads too. A
 * statement closes on the 1st for the month before; the admin pays it by hand and records it with
 * Mark paid, which writes the statement and its lines, logs it and emails the gallerist. Recording
 * never moves money. Admin only: the callers check `gallerist.cuts`. Server only.
 */

const keyOf = (galleristId: string, year: number, month: number, currency: string) =>
  `${galleristId}:${year}-${month}:${currency}`

const index = (year: number, month: number) => year * 12 + (month - 1)

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

function statusOf(total: number, paid: boolean): StatementStatus {
  if (paid) return 'paid'
  return total > 0 ? 'to-pay' : total === 0 ? 'nothing' : 'negative'
}

/** Every closed month's statement, per gallerist and currency, newest first. */
export async function loadStatements(now = new Date()): Promise<StatementRow[]> {
  const today = madridToday(now)
  const [ledger, recorded] = await Promise.all([
    loadCutLedger(undefined, now),
    prisma.galleristStatement.findMany({
      select: {
        galleristId: true,
        year: true,
        month: true,
        currency: true,
        totalCents: true,
        paidAt: true,
        method: true,
        reference: true,
        invoiceNumber: true,
        recordedByName: true,
      },
    }),
  ])

  const groups = new Map<string, LedgerEntry[]>()
  for (const entry of ledger) {
    // The open month (and any later one) isn't a statement yet.
    if (!entry.statement && index(entry.year, entry.month) >= index(today.year, today.month)) {
      continue
    }
    const key = keyOf(entry.galleristId, entry.year, entry.month, entry.currency)
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  const paid = new Map(
    recorded.map((s) => [keyOf(s.galleristId, s.year, s.month, s.currency.toLowerCase()), s]),
  )

  const galleristIds = [
    ...new Set([...groups.values()].map((entries) => entries[0].galleristId)),
    ...recorded.map((s) => s.galleristId),
  ]
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(galleristIds)] } },
    select: { id: true, name: true, lastName: true, email: true, profileImageUrl: true },
  })
  const userOf = new Map(users.map((u) => [u.id, u]))

  // A recorded statement with no line in the ledger any more can't happen (lines are never
  // deleted); it's still listed, with its recorded total.
  const keys = new Set([...groups.keys(), ...paid.keys()])
  const rows: StatementRow[] = []
  for (const key of keys) {
    const entries = groups.get(key) ?? []
    const record = paid.get(key) ?? null
    const [galleristId, ym, currency] = key.split(':')
    const [year, month] = ym.split('-').map(Number)
    const user = userOf.get(galleristId)
    const saleRows = entries.map(toSaleRow)
    const total = record?.totalCents ?? entries.reduce((sum, e) => sum + e.cents, 0)
    rows.push({
      key,
      gallerist: {
        id: galleristId,
        name: user ? fullName(user) : 'Former gallerist',
        firstName: user?.name ?? '',
        email: user?.email ?? null,
        imageUrl: user?.profileImageUrl ?? null,
      },
      year,
      month,
      currency,
      prints: salePrints(saleRows),
      totalCents: total,
      artists: [...new Set(entries.filter((e) => e.kind === 'cut').map((e) => e.artistName))].sort(
        (a, b) => a.localeCompare(b),
      ),
      status: statusOf(total, record !== null),
      paid: record
        ? {
            paidAt: record.paidAt.toISOString(),
            method: record.method,
            reference: record.reference,
            invoiceNumber: record.invoiceNumber,
            recordedByName: record.recordedByName,
          }
        : null,
      rows: saleRows,
    })
  }
  return rows.sort(
    (a, b) =>
      index(b.year, b.month) - index(a.year, a.month) ||
      a.gallerist.name.localeCompare(b.gallerist.name) ||
      a.currency.localeCompare(b.currency),
  )
}

export type MarkPaidRequest = MarkPaidInput & {
  galleristId: string
  year: number
  month: number
  currency: string
  /** The amount the admin saw: refused if the statement changed since. */
  totalCents: number
  /** The site's origin, for the email's link to the Sales page. */
  origin?: string
}

export type MarkPaidResult =
  | { ok: true; id: string; emailed: boolean }
  | { ok: false; status: number; error: string }

const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002'

const CHANGED = 'This statement changed since you opened it. Reload the page.'

/**
 * Mark paid (GC4): records a closed month's statement as paid by the admin, with exactly the lines
 * it pays (its cuts, and the refunds it takes back), the method, day, reference and the
 * gallerist's invoice number; one audit line; one email to the gallerist. Moves no money.
 */
export async function markStatementPaid(
  actor: Actor,
  input: MarkPaidRequest,
  now = new Date(),
): Promise<MarkPaidResult> {
  const { galleristId, year, month } = input
  const currency = String(input.currency ?? '').toLowerCase()
  if (
    !galleristId ||
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return { ok: false, status: 400, error: 'Unknown statement.' }
  }
  const today = madridToday(now)
  if (index(year, month) >= index(today.year, today.month)) {
    return { ok: false, status: 409, error: 'This month isn’t over yet: pay it from the 1st.' }
  }
  const checked = checkMarkPaid(input, { year, month }, madridDate(now))
  if (!checked.ok) return { ok: false, status: 400, error: checked.error }

  const gallerist = await prisma.user.findUnique({
    where: { id: galleristId },
    select: { id: true, name: true, lastName: true, email: true },
  })
  if (!gallerist) return { ok: false, status: 404, error: 'Unknown statement.' }

  const entries = (await loadCutLedger(galleristId, now)).filter(
    (e) => e.year === year && e.month === month && e.currency === currency && !e.statement,
  )
  const total = entries.reduce((sum, e) => sum + e.cents, 0)
  if (entries.length === 0) return { ok: false, status: 409, error: CHANGED }
  if (total !== input.totalCents) return { ok: false, status: 409, error: CHANGED }
  if (total <= 0) {
    return { ok: false, status: 409, error: 'There’s nothing to pay on this statement.' }
  }

  const recordedBy = await prisma.user.findUnique({
    where: { id: actor.person.id },
    select: { name: true, lastName: true },
  })
  let id: string
  try {
    const statement = await prisma.galleristStatement.create({
      data: {
        galleristId,
        year,
        month,
        currency,
        totalCents: total,
        paidAt: checked.paidAt,
        method: checked.method,
        reference: checked.reference,
        invoiceNumber: checked.invoiceNumber,
        recordedById: actor.person.id,
        recordedByName: recordedBy ? fullName(recordedBy) : actor.person.name,
        lines: {
          create: entries.map((e) => ({
            orderItemId: e.line.itemId,
            orderId: e.line.orderId,
            kind: e.kind,
            cents: e.cents,
          })),
        },
      },
      select: { id: true },
    })
    id = statement.id
  } catch (err) {
    // The month, or one of its lines, was recorded meanwhile (another tab, another admin).
    if (isUniqueViolation(err)) {
      return { ok: false, status: 409, error: 'Already marked paid. Reload the page.' }
    }
    throw err
  }

  const amount = formatMoneyCents(total, currency)
  await recordAudit(actor, {
    action: 'gallerist.statement-paid',
    record: { type: 'gallerist', id: galleristId, label: fullName(gallerist) },
    details: {
      statement: statementMonth({ year, month }),
      amount,
      method: methodLabel(checked.method),
      ...(checked.reference ? { reference: checked.reference } : {}),
      ...(checked.invoiceNumber ? { invoiceNumber: checked.invoiceNumber } : {}),
    },
  })

  let emailed = false
  if (gallerist.email) {
    const sent = await sendStatementPaidEmail(gallerist.email, {
      name: gallerist.name,
      month: monthName(month),
      amount,
      salesUrl: input.origin ? `${input.origin}/gallerist/sales` : null,
    }).catch(() => ({ ok: false as const, error: 'threw' }))
    emailed = sent.ok
    if (!sent.ok) {
      captureError(new Error('statement paid email not sent'), {
        flow: 'email',
        stage: 'gallerist-statement',
        level: 'warning',
      })
    }
  }
  return { ok: true, id, emailed }
}
