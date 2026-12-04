import { expect, test } from '@playwright/test'

import { orderCut, type CutStateInput } from '@/lib/galleristCut/cutState'

/**
 * docs/gallerist-cut GC3 (admin-order-money §2): a sold line's cut as the order page reads it, in
 * each state. Pure: no database. The cut is the one stored when the buyer paid, never recomputed.
 */

const NOW = new Date('2026-12-04T10:00:00Z')

const line = (over: Partial<CutStateInput> = {}): CutStateInput => ({
  galleristCents: 1500,
  galleristCutPct: 25,
  gallerist: { name: 'Maria', lastName: 'López' },
  galleryCents: 6000,
  paidOutAt: null,
  transferStatus: null,
  orderRefunded: false,
  paidOn: null,
  takenBackOn: null,
  ...over,
})

test('no stored cut: no lines (an artist with no gallerist, a gallerist’s own artwork)', () => {
  expect(orderCut(line({ galleristCents: null, galleristCutPct: null, gallerist: null }), NOW)).toBeNull()
})

test('before Done, Done, paid', () => {
  expect(orderCut(line(), NOW)).toEqual({
    galleristName: 'Maria López',
    pct: 25,
    cutCents: 1500,
    myCutCents: 4500,
    state: 'pending',
    text: 'Earned when the order is Done',
  })

  // Done 18 Nov (Madrid): November's statement.
  const done = line({ paidOutAt: new Date('2026-11-18T10:00:00Z'), transferStatus: 'paid' })
  expect(orderCut(done, NOW)).toMatchObject({
    state: 'earned',
    text: 'Earned 18 Nov · on Maria’s November statement',
  })
  // Late on 30 Nov in UTC is already 1 Dec in Madrid: December's statement.
  expect(
    orderCut(line({ paidOutAt: new Date('2026-11-30T23:30:00Z'), transferStatus: 'paid' }), NOW)
      ?.text,
  ).toBe('Earned 1 Dec · on Maria’s December statement')

  const paid = {
    ...done,
    paidOn: { year: 2026, month: 11, paidAt: new Date('2026-12-05T09:00:00Z') },
  }
  expect(orderCut(paid, NOW)).toMatchObject({
    state: 'paid',
    cutCents: 1500,
    myCutCents: 4500,
    text: 'Earned 18 Nov · on Maria’s November statement · paid 5 Dec',
  })
})

test('refunds: cancelled before the gallerist was paid, taken back after', () => {
  expect(orderCut(line({ orderRefunded: true }), NOW)).toMatchObject({
    state: 'cancelled',
    cutCents: 0,
    myCutCents: 6000,
    text: 'Cancelled with the refund',
  })
  const paidOn = { year: 2026, month: 11, paidAt: new Date('2026-12-05T09:00:00Z') }
  expect(
    orderCut(line({ paidOutAt: new Date('2026-11-18T10:00:00Z'), orderRefunded: true, paidOn }), NOW),
  ).toMatchObject({
    state: 'taken-back',
    cutCents: 1500,
    text: 'Taken back on Maria’s next statement',
  })
  expect(
    orderCut(
      line({
        paidOutAt: new Date('2026-11-18T10:00:00Z'),
        transferStatus: 'reversed',
        paidOn,
        takenBackOn: { year: 2027, month: 1, paidAt: new Date('2027-02-03T09:00:00Z') },
      }),
      NOW,
    )?.text,
  ).toBe('Taken back on Maria’s January 2027 statement')
})
