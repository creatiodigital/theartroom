import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { sendStatementPaidEmail } from '@/lib/emails/galleristEmails'
import { formatMoneyCents } from '@/lib/money'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { loadCutLedger } from './ledger'
import { monthStates } from './monthStates'
import { madridToday, monthName } from './salesView'
import { fullName, statementIndex as index } from './statementList'
import {
  checkMarkPaid,
  madridDate,
  methodLabel,
  statementMonth,
  type MarkPaidInput,
} from './statementsView'

/**
 * Mark paid (docs/gallerist-cut GC4; decisions 12, 13, 16; Q-GC4): the admin pays a closed month's
 * statement by hand and records it here, which writes the statement and its lines, logs it and
 * emails the gallerist. Recording never moves money. The list is ./statementList, Settle… ./settle.
 * Admin only: the caller checks `gallerist.cuts`. Server only.
 */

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
 * it pays (its month state's payRows, ./monthStates: the rows of a carry it took in, then its own
 * cuts and the refunds it takes back; never an earlier month still To pay), the method, day,
 * reference and the gallerist's invoice number; one audit line; one email to the gallerist. Only a
 * month To pay (closed, above zero). Moves no money.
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
    select: { id: true, name: true, lastName: true, email: true, galleristCutEnabled: true },
  })
  if (!gallerist) return { ok: false, status: 404, error: 'Unknown statement.' }

  // The same month states as the list and the gallerist's page.
  const ledger = (await loadCutLedger(galleristId, now)).filter((e) => e.currency === currency)
  const state = monthStates(ledger, today).find((s) => s.year === year && s.month === month)
  if (!state) return { ok: false, status: 409, error: CHANGED }
  if (state.status === 'paid' || state.status === 'settled') {
    return { ok: false, status: 409, error: 'Already marked paid. Reload the page.' }
  }
  const entries = state.payRows
  const total = state.total
  if (total !== input.totalCents) return { ok: false, status: 409, error: CHANGED }
  if (state.status !== 'to-pay' || total <= 0) {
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
            uniqueSaleId: e.line.saleId,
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
      // With their cut off since (./cutSwitch), they have no Sales page to open.
      salesUrl:
        input.origin && gallerist.galleristCutEnabled ? `${input.origin}/gallerist/sales` : null,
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
