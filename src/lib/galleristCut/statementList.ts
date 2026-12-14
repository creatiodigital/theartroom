import prisma from '@/lib/prisma'

import { loadCutLedger, SETTLED_METHOD, type LedgerEntry } from './ledger'
import { monthIndex, monthStates, unpaidBalance, type MonthState } from './monthStates'
import { madridToday, saleCount, toSaleRow } from './salesView'
import type { StatementRow } from './statementsView'

/**
 * Payouts › Gallerists' list (docs/gallerist-cut GC4; decisions 12, 13; Q-GC4): each gallerist's
 * monthly statements, the month states (./monthStates) of the cut ledger (./ledger), the one the
 * gallerist's Sales page reads too. A statement closes on the 1st for the month before; a closed
 * month at €0.00 or below carries into the next. A deactivated gallerist's open month is listed
 * too, and their latest row gets Settle… when what's unpaid is below zero. Read only, and free of
 * the session and email code (Mark paid is ./statements, Settle… ./settle), so specs can load it.
 * Admin only: the callers check `gallerist.cuts`. Server only.
 */

export const keyOf = (galleristId: string, year: number, month: number, currency: string) =>
  `${galleristId}:${year}-${month}:${currency}`

export const statementIndex = (year: number, month: number) => monthIndex({ year, month })

export const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

type Recorded = {
  galleristId: string
  year: number
  month: number
  currency: string
  totalCents: number
  paidAt: Date
  method: string
  reference: string | null
  invoiceNumber: string | null
  recordedByName: string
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

  const byGallerist = new Map<string, LedgerEntry[]>()
  for (const entry of ledger) {
    byGallerist.set(entry.galleristId, [...(byGallerist.get(entry.galleristId) ?? []), entry])
  }
  const paid = new Map<string, Recorded>(
    recorded.map((s) => [keyOf(s.galleristId, s.year, s.month, s.currency.toLowerCase()), s]),
  )

  const users = await prisma.user.findMany({
    where: {
      id: { in: [...new Set([...byGallerist.keys(), ...recorded.map((s) => s.galleristId)])] },
    },
    select: {
      id: true,
      name: true,
      lastName: true,
      email: true,
      profileImageUrl: true,
      galleristStatus: true,
    },
  })
  const userOf = new Map(users.map((u) => [u.id, u]))
  const galleristOf = (id: string) => {
    const user = userOf.get(id)
    return {
      id,
      name: user ? fullName(user) : 'Former gallerist',
      firstName: user?.name ?? '',
      email: user?.email ?? null,
      imageUrl: user?.profileImageUrl ?? null,
    }
  }

  const rows: StatementRow[] = []
  const listed = new Set<string>()
  const paidOf = (record: Recorded | null) =>
    record
      ? {
          paidAt: record.paidAt.toISOString(),
          method: record.method,
          reference: record.reference,
          invoiceNumber: record.invoiceNumber,
          recordedByName: record.recordedByName,
        }
      : null

  for (const [galleristId, entries] of byGallerist) {
    const deactivated = userOf.get(galleristId)?.galleristStatus === 'deactivated'
    const states: MonthState<LedgerEntry>[] = monthStates(entries, today)
    const mine: StatementRow[] = []
    for (const state of states) {
      // The open month isn't a statement yet; only a deactivated gallerist's is listed (Settle…).
      if (state.status === 'open' && !deactivated) continue
      const key = keyOf(galleristId, state.year, state.month, state.currency)
      const record =
        state.status === 'paid' || state.status === 'settled' ? (paid.get(key) ?? null) : null
      const saleRows = state.rows.map(toSaleRow)
      listed.add(key)
      mine.push({
        key,
        gallerist: galleristOf(galleristId),
        year: state.year,
        month: state.month,
        currency: state.currency,
        sold: saleCount(saleRows),
        totalCents: record?.totalCents ?? state.total,
        artists: [
          ...new Set(state.rows.filter((e) => e.kind === 'cut').map((e) => e.artistName)),
        ].sort((a, b) => a.localeCompare(b)),
        status: state.status,
        carriedIn: state.carriedIn
          ? { from: state.carriedIn.from, cents: state.carriedIn.cents }
          : null,
        carriedTo: state.carriedTo,
        paid: paidOf(record),
        rows: saleRows,
        settle: null,
      })
    }
    // Settle… on the latest row of a deactivated gallerist whose unpaid balance is below zero.
    if (deactivated) {
      for (const { currency, cents } of unpaidBalance(entries)) {
        if (cents >= 0) continue
        const latest = mine
          .filter((r) => r.currency === currency)
          .reduce<StatementRow | null>(
            (a, b) =>
              !a || statementIndex(b.year, b.month) > statementIndex(a.year, a.month) ? b : a,
            null,
          )
        if (latest) latest.settle = { balanceCents: cents }
      }
    }
    rows.push(...mine)
  }

  // A recorded statement with no line in the ledger any more can't happen (lines are never
  // deleted); it's still listed, with its recorded total.
  for (const [key, record] of paid) {
    if (listed.has(key)) continue
    rows.push({
      key,
      gallerist: galleristOf(record.galleristId),
      year: record.year,
      month: record.month,
      currency: record.currency.toLowerCase(),
      sold: { prints: 0, originals: 0 },
      totalCents: record.totalCents,
      artists: [],
      status: record.method === SETTLED_METHOD ? 'settled' : 'paid',
      carriedIn: null,
      carriedTo: null,
      paid: paidOf(record),
      rows: [],
      settle: null,
    })
  }

  return rows.sort(
    (a, b) =>
      statementIndex(b.year, b.month) - statementIndex(a.year, a.month) ||
      a.gallerist.name.localeCompare(b.gallerist.name) ||
      a.currency.localeCompare(b.currency),
  )
}
