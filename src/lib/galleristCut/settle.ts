import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { formatMoneyCents } from '@/lib/money'
import prisma from '@/lib/prisma'

import { loadCutLedger, SETTLED_METHOD } from './ledger'
import { monthIndex } from './monthStates'
import { fullName } from './statementList'
import { checkSettle, madridDate, statementMonth, type SettleInput } from './statementsView'

/**
 * Settle… (docs/gallerist-cut Q-GC4, owner 2026-12-04): a negative month carries into the next
 * one by itself, so a gallerist is never asked to send money back. The one exception is a
 * deactivated gallerist whose unpaid balance is below zero: no cuts will ever cover it, so the
 * admin settles it by hand, case by case, with a note. This only records it: no email, no money
 * moves. Admin only: the caller checks `gallerist.cuts`. Server only.
 *
 * It writes a statement with the method `settled` and the note in `reference` (no schema change;
 * a dedicated column would need the owner's OK), in the latest month that holds an unpaid row,
 * with every unpaid row as its lines; and one audit line.
 */

export type SettleRequest = SettleInput & {
  galleristId: string
  currency: string
  /** The balance the admin saw: refused if it changed since. */
  totalCents: number
}

export type SettleResult = { ok: true; id: string } | { ok: false; status: number; error: string }

const CHANGED = 'This balance changed since you opened it. Reload the page.'

const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002'

export async function settleBalance(
  actor: Actor,
  input: SettleRequest,
  now = new Date(),
): Promise<SettleResult> {
  const galleristId = String(input.galleristId ?? '')
  const currency = String(input.currency ?? '').toLowerCase()
  if (!galleristId || !currency) return { ok: false, status: 400, error: 'Unknown balance.' }
  const checked = checkSettle(input, madridDate(now))
  if (!checked.ok) return { ok: false, status: 400, error: checked.error }

  const gallerist = await prisma.user.findUnique({
    where: { id: galleristId },
    select: { id: true, name: true, lastName: true, galleristStatus: true },
  })
  if (!gallerist) return { ok: false, status: 404, error: 'Unknown balance.' }
  if (gallerist.galleristStatus !== 'deactivated') {
    return {
      ok: false,
      status: 409,
      error:
        'Only a deactivated gallerist’s balance is settled by hand. A negative month carries into the next one.',
    }
  }

  const unpaid = (await loadCutLedger(galleristId, now)).filter(
    (e) => e.currency === currency && e.paid === null,
  )
  const balance = unpaid.reduce((sum, e) => sum + e.cents, 0)
  if (unpaid.length === 0 || balance >= 0) {
    return { ok: false, status: 409, error: 'There’s no negative balance to settle.' }
  }
  if (balance !== input.totalCents) return { ok: false, status: 409, error: CHANGED }

  // The latest month with an unpaid row: no statement holds it yet (the ledger's placement).
  const latest = unpaid.reduce((a, b) => (monthIndex(b) > monthIndex(a) ? b : a))
  const recordedBy = await prisma.user.findUnique({
    where: { id: actor.person.id },
    select: { name: true, lastName: true },
  })
  let id: string
  try {
    const statement = await prisma.galleristStatement.create({
      data: {
        galleristId,
        year: latest.year,
        month: latest.month,
        currency,
        totalCents: balance,
        paidAt: checked.settledAt,
        method: SETTLED_METHOD,
        reference: checked.note,
        invoiceNumber: null,
        recordedById: actor.person.id,
        recordedByName: recordedBy ? fullName(recordedBy) : actor.person.name,
        lines: {
          create: unpaid.map((e) => ({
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
    // Settled or paid meanwhile (another tab, another admin).
    if (isUniqueViolation(err)) {
      return { ok: false, status: 409, error: 'Already settled. Reload the page.' }
    }
    throw err
  }

  await recordAudit(actor, {
    action: 'gallerist.balance-settled',
    record: { type: 'gallerist', id: galleristId, label: fullName(gallerist) },
    details: {
      statement: statementMonth(latest),
      amount: formatMoneyCents(balance, currency),
      note: checked.note,
    },
  })
  return { ok: true, id }
}
