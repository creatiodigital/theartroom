import prisma from '@/lib/prisma'

import { loadCutLedger, type LedgerEntry } from './ledger'
import { madridToday, salePrints, toSaleRow } from './salesView'
import type { StatementRow, StatementStatus } from './statementsView'

/**
 * Payouts › Gallerists' list (docs/gallerist-cut GC4; decisions 12, 13): each gallerist's monthly
 * statements from the cut ledger (./ledger), the one the gallerist's Sales page reads too. A
 * statement closes on the 1st for the month before. Read only, and free of the session and email
 * code (Mark paid is ./statements), so specs can load it. Admin only: the callers check
 * `gallerist.cuts`. Server only.
 */

export const keyOf = (galleristId: string, year: number, month: number, currency: string) =>
  `${galleristId}:${year}-${month}:${currency}`

export const statementIndex = (year: number, month: number) => year * 12 + (month - 1)

export const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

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
    if (
      !entry.statement &&
      statementIndex(entry.year, entry.month) >= statementIndex(today.year, today.month)
    ) {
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
      statementIndex(b.year, b.month) - statementIndex(a.year, a.month) ||
      a.gallerist.name.localeCompare(b.gallerist.name) ||
      a.currency.localeCompare(b.currency),
  )
}
