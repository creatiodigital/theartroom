/**
 * Where each of a gallerist's statement months stands (docs/gallerist-cut GC4/GC5, Q-GC4): one
 * pure function that the gallerist's Sales page, the admin's statements and Mark paid all read,
 * so they never disagree. Client-safe.
 *
 * Owner, Q-GC4 (2026-12-04): a closed month whose total isn't above zero (refunds taken back
 * larger than its cuts, or €0.00) carries into the next month with rows; that month starts with
 * "Carried from November −€12.00" and is payable only once its total is above zero. A carry still
 * left at the end lands on the current month. An earlier month still To pay is never swept in.
 *
 * Per currency (never added across), months ascending. A row sits in its display month (the
 * ledger's placement: the first month from its own on that has no paid statement, or whose
 * statement paid it), so rows carried into a later statement still show under their own month.
 * Unpaid rows follow the live carry; paid rows follow the statement that paid them, so a month's
 * history never changes once paid (not even when a later Settle… takes in an older month).
 */

export type YearMonth = { year: number; month: number }

/** The statement that paid a row (Mark paid), or settled it by hand (Settle…). */
export type RowPaid = { year: number; month: number; paidAt: string; settled: boolean }

export type StateRow = {
  /** The display month (Europe/Madrid). */
  year: number
  month: number
  currency: string
  /** Positive for a cut, negative for a refund taken back. */
  cents: number
  paid: RowPaid | null
}

/**
 * paid / settled: its own statement paid it (Mark paid / Settle…). to-pay: closed, above zero,
 * not paid yet. carried: closed at €0.00 or below, carried into a later month (or, afterwards,
 * its rows paid on a later statement). open: the current month, or a later one.
 */
export type MonthStatus = 'paid' | 'settled' | 'to-pay' | 'carried' | 'open'

export type CarriedIn<R> = {
  /** The month the carry comes from (the last one in the chain). */
  from: YearMonth
  cents: number
  /** Every row the carry holds, from all the months it went through. */
  rows: R[]
}

export type MonthState<R extends StateRow> = YearMonth & {
  currency: string
  /** The rows shown under this month. */
  rows: R[]
  carriedIn: CarriedIn<R> | null
  /** What this month's statement pays: the carry's rows, then its own rows not paid elsewhere. */
  payRows: R[]
  /** The sum of payRows: the statement's amount, the carry included. */
  total: number
  status: MonthStatus
  /** ISO, for paid and settled. */
  paidAt: string | null
  /** A carried month: the month its total went on to. */
  carriedTo: YearMonth | null
}

export const monthIndex = ({ year, month }: YearMonth) => year * 12 + (month - 1)
const sameMonth = (a: YearMonth, b: YearMonth) => a.year === b.year && a.month === b.month
const sum = (rows: StateRow[]) => rows.reduce((total, r) => total + r.cents, 0)
const paidIn = (row: StateRow, m: YearMonth) => row.paid !== null && sameMonth(row.paid, m)

function statesOfCurrency<R extends StateRow>(
  currency: string,
  rows: R[],
  today: YearMonth,
): MonthState<R>[] {
  const byMonth = new Map<number, R[]>()
  for (const row of rows) {
    const i = monthIndex(row)
    byMonth.set(i, [...(byMonth.get(i) ?? []), row])
  }
  /** The rows a statement paid (by its month), from every month they show under. */
  const paidBy = new Map<number, R[]>()
  for (const row of rows) {
    if (!row.paid) continue
    const i = monthIndex(row.paid)
    paidBy.set(i, [...(paidBy.get(i) ?? []), row])
  }

  /**
   * A month whose rows a statement paid (its own, or a later one's: a carry): what that
   * statement took in from the months before this one, and where this month's total went next.
   */
  const paidChain = (statementAt: number, here: number) => {
    const all = paidBy.get(statementAt) ?? []
    const before = all.filter((r) => monthIndex(r) < here)
    const from = before.reduce<R | null>(
      (a, b) => (!a || monthIndex(b) > monthIndex(a) ? b : a),
      null,
    )
    const next = all
      .filter((r) => monthIndex(r) > here)
      .reduce<R | null>((a, b) => (!a || monthIndex(b) < monthIndex(a) ? b : a), null)
    return {
      carriedIn: from
        ? { from: { year: from.year, month: from.month }, cents: sum(before), rows: before }
        : null,
      own: all.filter((r) => monthIndex(r) === here),
      next: next ? { year: next.year, month: next.month } : null,
    }
  }

  type Carry = CarriedIn<R> & { state: MonthState<R> }
  const states: MonthState<R>[] = []
  /** The live carry: unpaid rows of months that closed at €0.00 or below. */
  let carry: Carry | null = null

  for (const i of [...byMonth.keys()].sort((a, b) => a - b)) {
    // `as`: TS would narrow it to the initial null (the loop assigns it through `prev`).
    const prev = carry as Carry | null
    const own = byMonth.get(i)!
    const m = { year: own[0].year, month: own[0].month }
    const base = { ...m, currency, rows: own, paidAt: null, carriedTo: null }
    const statement = own.find((r) => paidIn(r, m))?.paid ?? null
    const unpaid = own.filter((r) => r.paid === null)

    if (statement) {
      // Its own statement paid it, with the carry that statement took in. A month paid takes
      // nothing new, so a live carry goes on to the next month.
      const chain = paidChain(i, i)
      const payRows = [...(chain.carriedIn?.rows ?? []), ...chain.own]
      states.push({
        ...base,
        carriedIn: chain.carriedIn,
        payRows,
        total: sum(payRows),
        status: statement.settled ? 'settled' : 'paid',
        paidAt: statement.paidAt,
      })
      continue
    }

    if (unpaid.length === 0) {
      // Carried, and paid since on a later statement: as it was carried then.
      const at = monthIndex(own[0].paid!)
      const chain = paidChain(at, i)
      const payRows = [...(chain.carriedIn?.rows ?? []), ...chain.own]
      states.push({
        ...base,
        carriedIn: chain.carriedIn,
        payRows,
        total: sum(payRows),
        status: 'carried',
        carriedTo: chain.next ?? own[0].paid,
      })
      continue
    }

    // Not paid: the carry lands here; payable once closed and above zero.
    const payRows = [...(prev?.rows ?? []), ...unpaid]
    const total = sum(payRows)
    const status: MonthStatus = i >= monthIndex(today) ? 'open' : total > 0 ? 'to-pay' : 'carried'
    const state: MonthState<R> = {
      ...base,
      carriedIn: prev ? { from: prev.from, cents: prev.cents, rows: prev.rows } : null,
      payRows,
      total,
      status,
    }
    if (prev) prev.state.carriedTo = m
    carry = status === 'carried' ? { from: m, cents: total, rows: payRows, state } : null
    states.push(state)
  }

  // A carry left at the end lands on the current month.
  const last = carry as Carry | null
  if (last && monthIndex(last.from) < monthIndex(today)) {
    last.state.carriedTo = today
    states.push({
      ...today,
      currency,
      rows: [],
      carriedIn: { from: last.from, cents: last.cents, rows: last.rows },
      payRows: last.rows,
      total: last.cents,
      status: 'open',
      paidAt: null,
      carriedTo: null,
    })
  }
  return states
}

/**
 * Every month's state, per currency (euros first), months ascending. Give it one gallerist's
 * rows; `today` is this month in Europe/Madrid.
 */
export function monthStates<R extends StateRow>(rows: R[], today: YearMonth): MonthState<R>[] {
  const currencies = [...new Set(rows.map((r) => r.currency))].sort((a, b) =>
    a === 'eur' ? -1 : b === 'eur' ? 1 : a.localeCompare(b),
  )
  return currencies.flatMap((currency) =>
    statesOfCurrency(
      currency,
      rows.filter((r) => r.currency === currency),
      today,
    ),
  )
}

/** What's still unpaid, per currency: every row no statement has paid. */
export function unpaidBalance(rows: StateRow[]): { currency: string; cents: number }[] {
  const totals = new Map<string, number>()
  for (const r of rows) {
    if (r.paid === null) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.cents)
  }
  return [...totals]
    .map(([currency, cents]) => ({ currency, cents }))
    .sort((a, b) =>
      a.currency === 'eur' ? -1 : b.currency === 'eur' ? 1 : a.currency.localeCompare(b.currency),
    )
}
