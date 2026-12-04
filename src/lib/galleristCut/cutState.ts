/**
 * A sold line's gallerist cut as the admin reads it on the order (docs/gallerist-cut GC3,
 * admin-order-money.dc.html §2): the stored cut, what the gallery keeps, and where it stands.
 * Pure: the order page and the specs say the same.
 *
 *  - Before the order is Done: "Earned when the order is Done".
 *  - Done (delivered, the artist paid): "Earned 18 Nov · on Maria's November statement".
 *  - Its statement paid: "… · paid 5 Dec".
 *  - Refunded before the gallerist was paid: €0.00, "Cancelled with the refund" (decision 13).
 *  - Refunded after: "Taken back on Maria's December statement" (or "next statement" until then).
 *
 * Done is the artist's Sales rule (rule 3): the payout stamped and not reversed, the order not
 * refunded. Months and days in the gallery's time zone.
 */

import { madridYearMonth } from './panelView'

const ZONE = 'Europe/Madrid'

const day = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short' }).format(date)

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

/** "November"; "November 2025" when it isn't this year. */
const monthName = (year: number, month: number, now: Date) =>
  `${MONTHS[month - 1]}${year === madridYearMonth(now).year ? '' : ` ${year}`}`

export type StatementRef = { year: number; month: number; paidAt: Date }

export type CutStateInput = {
  /** As stored when the buyer paid; null = no cut on this line. */
  galleristCents: number | null
  galleristCutPct: number | null
  gallerist: { name: string; lastName: string } | null
  galleryCents: number
  paidOutAt: Date | null
  transferStatus: string | null
  orderRefunded: boolean
  /** The statement that paid this cut, and the one it was taken back on. */
  paidOn: StatementRef | null
  takenBackOn: StatementRef | null
}

export type OrderCutState = 'pending' | 'earned' | 'paid' | 'cancelled' | 'taken-back'

export type OrderCut = {
  galleristName: string
  pct: number
  /** The stored cut; 0 once cancelled with a refund before it was paid. */
  cutCents: number
  /** The gallery commission minus that. */
  myCutCents: number
  state: OrderCutState
  text: string
}

export function orderCut(line: CutStateInput, now = new Date()): OrderCut | null {
  if (line.galleristCents === null || line.galleristCutPct === null || !line.gallerist) return null
  const first = line.gallerist.name
  const name = `${line.gallerist.name} ${line.gallerist.lastName}`.trim()
  const statement = (ref: { year: number; month: number }) =>
    `${first}’s ${monthName(ref.year, ref.month, now)} statement`
  const base = { galleristName: name, pct: line.galleristCutPct }
  const kept = (cut: number) => line.galleryCents - cut

  const cancelled = line.orderRefunded || line.transferStatus === 'reversed'
  if (cancelled) {
    if (!line.paidOn) {
      return {
        ...base,
        cutCents: 0,
        myCutCents: kept(0),
        state: 'cancelled',
        text: 'Cancelled with the refund',
      }
    }
    return {
      ...base,
      cutCents: line.galleristCents,
      myCutCents: kept(line.galleristCents),
      state: 'taken-back',
      text: line.takenBackOn
        ? `Taken back on ${statement(line.takenBackOn)}`
        : `Taken back on ${first}’s next statement`,
    }
  }

  const stored = {
    ...base,
    cutCents: line.galleristCents,
    myCutCents: kept(line.galleristCents),
  }
  if (!line.paidOutAt) {
    return { ...stored, state: 'pending', text: 'Earned when the order is Done' }
  }
  const earned = `Earned ${day(line.paidOutAt)} · on ${statement(madridYearMonth(line.paidOutAt))}`
  if (line.paidOn) {
    return { ...stored, state: 'paid', text: `${earned} · paid ${day(line.paidOn.paidAt)}` }
  }
  return { ...stored, state: 'earned', text: earned }
}
