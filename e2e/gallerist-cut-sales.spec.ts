import { expect, test, type APIRequestContext } from '@playwright/test'

import { loadCutLedger } from '@/lib/galleristCut/ledger'
import { monthStates } from '@/lib/galleristCut/monthStates'
import {
  galleristSalesToCsv,
  homeSales,
  refundText,
  saleArtistCount,
  salesByMonth,
  saleCount,
  saleTotals,
  soldCount,
  toBePaid,
  toSaleRow,
  type GalleristSaleRow,
} from '@/lib/galleristCut/salesView'
import prisma from '@/lib/prisma'

import { deleteCutOrders, markLineDone, placeCutOrder } from './gallerist-cut-helpers'
import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerist-cut GC5: Gallerist › Sales. The ledger (decisions 6, 12, 13): a cut appears once
 * its order is Done, in the month it was Done (Europe/Madrid); a cut already paid stays paid, and a
 * refund after that is a negative row in the refund's month; a refund before payment leaves
 * nothing; nothing new goes into a month already paid. Q-GC4: a closed month at €0.00 or below
 * carries into the next ("Carried from November"); Q-GC5: the yearly prints count leaves out
 * prints refunded since. A gallerist reads only their own cuts, and never the buyer, the sale
 * price or the artist's earnings.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let admin: APIRequestContext
let gallerist: APIRequestContext
const closers: (() => Promise<void>)[] = []
const orderIds: string[] = []
const otherTitle = () => `outside-work-${fx.tag}`

// Fixed months in the past, so the run never depends on today.
const at = (iso: string) => new Date(iso)

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asAdmin = await adminApi(browser, baseURL)
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  admin = asAdmin.request
  gallerist = asGallerist.request
  closers.push(asAdmin.close, asGallerist.close)
})

test.afterAll(async () => {
  for (const close of closers) await close()
  await deleteCutOrders(orderIds, [fx?.galleristId].filter(Boolean) as string[])
  await teardownGalleristFixture(fx)
})

test('the ledger: Done month, paid stays paid, refunds after payment, a paid month takes nothing new', async () => {
  await prisma.user.update({ where: { id: fx.managedId }, data: { galleristCutPct: 20 } })
  const line = { artworkId: fx.managedArtworkId, artistUserId: fx.managedId }
  const place = async (galleryCents: number) => {
    const o = await placeCutOrder([{ ...line, galleryCents }])
    orderIds.push(o.orderId)
    return { orderId: o.orderId, itemId: o.itemIds[0] }
  }
  const paid = await place(6000) // €12.00, Done 10 Mar, paid on March's statement
  const late = await place(5000) // €10.00, Done 20 Mar, missed March's statement
  const refundedAfter = await place(4000) // €8.00, Done 15 Mar, paid, refunded 2 May
  const refundedBefore = await place(3000) // €6.00, Done 5 Apr, refunded before payment
  const open = await place(2000) // not Done
  const other = await place(9000) // another gallerist's line

  await markLineDone(paid.orderId, paid.itemId, at('2024-03-10T12:00:00Z'))
  await markLineDone(late.orderId, late.itemId, at('2024-03-20T12:00:00Z'))
  await markLineDone(refundedAfter.orderId, refundedAfter.itemId, at('2024-03-15T12:00:00Z'))
  await markLineDone(refundedBefore.orderId, refundedBefore.itemId, at('2024-04-05T12:00:00Z'))
  await markLineDone(other.orderId, other.itemId, at('2024-03-12T12:00:00Z'))
  // Not this gallerist's: stamped for someone else when the buyer paid.
  await prisma.printOrderItem.update({
    where: { id: other.itemId },
    data: { galleristUserId: fx.outsideId },
  })

  // March's statement, paid 3 April: the two cuts it paid.
  await prisma.galleristStatement.create({
    data: {
      galleristId: fx.galleristId,
      year: 2024,
      month: 3,
      currency: 'eur',
      totalCents: 1200 + 800,
      paidAt: at('2024-04-03T09:00:00Z'),
      method: 'Bank transfer',
      recordedByName: 'E2E',
      lines: {
        create: [
          { orderItemId: paid.itemId, kind: 'cut', cents: 1200 },
          { orderItemId: refundedAfter.itemId, kind: 'cut', cents: 800 },
        ],
      },
    },
  })
  for (const [order, when] of [
    [refundedAfter.orderId, '2024-05-02T10:00:00Z'],
    [refundedBefore.orderId, '2024-04-20T10:00:00Z'],
  ] as const) {
    await prisma.printOrder.update({ where: { id: order }, data: { paymentStatus: 'refunded' } })
    await prisma.printOrderEvent.create({
      data: {
        orderId: order,
        kind: 'admin_action',
        actor: 'system',
        message: 'Refund issued',
        at: at(when),
      },
    })
  }

  const ledger = await loadCutLedger(fx.galleristId)
  const byKey = new Map(ledger.map((e) => [e.key, e]))
  expect(ledger.map((e) => e.key).sort()).toEqual(
    [
      `cut:item:${paid.itemId}`,
      `cut:item:${late.itemId}`,
      `cut:item:${refundedAfter.itemId}`,
      `refund:item:${refundedAfter.itemId}`,
    ].sort(),
  )
  expect(byKey.get(`cut:item:${paid.itemId}`)).toMatchObject({
    year: 2024,
    month: 3,
    cents: 1200,
    cutPct: 20,
    refunded: false,
    paid: { year: 2024, month: 3, paidAt: '2024-04-03T09:00:00.000Z', settled: false },
  })
  // March is paid: the late cut waits for April's statement.
  expect(byKey.get(`cut:item:${late.itemId}`)).toMatchObject({
    year: 2024,
    month: 4,
    cents: 1000,
    paid: null,
  })
  // Paid, then refunded: the cut stays where it was paid, and comes off in May.
  expect(byKey.get(`cut:item:${refundedAfter.itemId}`)).toMatchObject({
    month: 3,
    cents: 800,
    refunded: true,
    paid: { month: 3 },
  })
  expect(byKey.get(`refund:item:${refundedAfter.itemId}`)).toMatchObject({
    kind: 'refund',
    year: 2024,
    month: 5,
    cents: -800,
    paid: null,
  })
  // Not Done yet, or refunded before payment: nothing.
  for (const line of [open, refundedBefore]) {
    expect(ledger.some((e) => e.line.itemId === line.itemId)).toBe(false)
  }
  // Newest month first.
  expect(ledger[0].month).toBe(5)

  // Never the buyer, the sale price or the artist's earnings.
  for (const entry of ledger) {
    for (const key of ['galleryCents', 'artistCents', 'buyerEmail', 'buyerName', 'totalCents']) {
      expect(entry).not.toHaveProperty(key)
    }
  }

  // The admin's view of every gallerist holds the other line too, under its own gallerist.
  const all = await loadCutLedger()
  expect(all.find((e) => e.key === `cut:item:${other.itemId}`)?.galleristId).toBe(fx.outsideId)
})

test('the page: only the gallerist’s own cuts, no buyer, sale price or artist earnings', async () => {
  const res = await gallerist.get('/gallerist/sales')
  expect(res.status()).toBe(200)
  const html = await res.text()
  expect(html).toContain(`managed-work-${fx.tag}`)
  expect(html).not.toContain(otherTitle())
  for (const hidden of [
    'e2e-cut-buyer@example.invalid',
    'E2E Cut Buyer',
    'galleryCents',
    'artistCents',
  ]) {
    expect(html).not.toContain(hidden)
  }

  // Not a gallerist (the admin, not viewing as one): back to their own pages.
  const notGallerist = await admin.get('/gallerist/sales', { maxRedirects: 0 })
  expect([302, 303, 307, 308]).toContain(notGallerist.status())
})

const row = (over: Partial<GalleristSaleRow>): GalleristSaleRow => ({
  key: 'cut:item:1',
  kind: 'cut',
  artistId: 'a1',
  artistName: 'Tomás Rivera',
  deliveredAt: '2026-11-18T10:00:00Z',
  refundedAt: null,
  refunded: false,
  year: 2026,
  month: 12,
  paid: null,
  quantity: 1,
  cutPct: 20,
  cents: 960,
  currency: 'eur',
  artworkTitle: 'Night Garden I',
  artworkImageUrl: null,
  edition: { kind: 'limited', numbers: [3], editionSize: 25, variantName: 'Medium' },
  split: null,
  ...over,
})

test('the page’s months, To be paid, refund line and CSV', () => {
  const today = { year: 2026, month: 12 }
  const novemberPaid = { year: 2026, month: 11, paidAt: '2026-12-05T09:00:00Z', settled: false }
  const rows = [
    row({ key: 'cut:item:1' }),
    row({
      key: 'refund:item:2',
      kind: 'refund',
      cents: -1820,
      refunded: true,
      refundedAt: '2026-12-09T10:00:00Z',
    }),
    row({ key: 'cut:item:2', month: 11, cents: 1820, refunded: true, paid: novemberPaid }),
    row({ key: 'cut:item:3', month: 11, cents: 1200, quantity: 2, paid: novemberPaid }),
  ]

  const states = monthStates(rows, today)
  const months = salesByMonth(rows, states, today, { year: 2026, filtered: false })
  expect(months.map((m) => m.label)).toEqual(['December 2026', 'November 2026'])
  // Below zero (a refund larger than its cuts): never "to be paid".
  expect(months[0].status).toEqual({ text: 'so far · comes off your next cuts', tag: null })
  expect(months[1].status).toEqual({ text: 'Paid 5 Dec', tag: 'paid' })
  // A refund row is money only: one print in December, three in November.
  expect(saleCount(months[0].rows)).toEqual({ prints: 1, originals: 0 })
  expect(saleCount(months[1].rows)).toEqual({ prints: 3, originals: 0 })
  expect(months[0].totals).toEqual([{ currency: 'eur', cents: 960 - 1820 }])
  expect(months.every((m) => m.carries.length === 0)).toBe(true)
  expect(refundText(rows[1], months[0].paymentMonth)).toBe(
    'refunded 9 Dec · taken off your December payment',
  )

  expect(toBePaid(states, today)).toEqual({
    totals: [{ currency: 'eur', cents: 960 - 1820 }],
    caption: 'December so far, comes off your next cuts',
    short: 'Off your next cuts',
  })
  // Early in a month, the month before is still to be paid too.
  expect(
    toBePaid(monthStates([row({ month: 11 }), row({ key: 'cut:item:9' })], today), today).caption,
  ).toBe('November, paid in early December · December so far, paid in early January')
  expect(toBePaid([], today).totals).toEqual([])

  const csv = galleristSalesToCsv(rows).replace(/^﻿/, '').split('\r\n')
  expect(csv[0]).toBe(
    'Delivered,Artwork,Artist,Edition type,Variant,Number,Edition size,Cut %,Earned,Currency,Statement month,Paid on',
  )
  expect(csv[2]).toContain(',-18.20,EUR,2026-12,')
  expect(csv[3]).toMatch(/,Limited,Medium,3,25,20,18\.20,EUR,2026-11,2026-12-05$/)
})

test('the ledger rows as the page gets them: no line, statement or gallerist ids', async () => {
  const ledger = await loadCutLedger(fx.galleristId)
  const rows = ledger.map(toSaleRow)
  expect(rows.length).toBeGreaterThan(0)
  for (const r of rows) {
    for (const key of ['line', 'galleristId', 'statement']) expect(r).not.toHaveProperty(key)
    if (r.paid) expect(Object.keys(r.paid).sort()).toEqual(['month', 'paidAt', 'settled', 'year'])
  }
})

test('Q-GC4: a negative month carries into the next, which starts with the carry', () => {
  const today = { year: 2026, month: 12 }
  const octoberPaid = { year: 2026, month: 10, paidAt: '2026-11-04T12:00:00Z', settled: false }
  // October paid €12.00; refunded in November (−€12.00) with a €5.00 cut: November is −€7.00.
  const rows = [
    row({ key: 'cut:item:c', month: 12, cents: 900, artistId: 'a2', artistName: 'Ana Kowalski' }),
    row({
      key: 'refund:item:a',
      kind: 'refund',
      month: 11,
      cents: -1200,
      refunded: true,
      refundedAt: '2026-11-10T10:00:00Z',
    }),
    row({ key: 'cut:item:b', month: 11, cents: 500 }),
    row({ key: 'cut:item:a', month: 10, cents: 1200, refunded: true, paid: octoberPaid }),
  ]
  const states = monthStates(rows, today)
  expect(states.map((s) => `${s.month}:${s.status}:${s.total}`)).toEqual([
    '10:paid:1200',
    '11:carried:-700',
    '12:open:200',
  ])
  expect(states[1].carriedTo).toEqual({ year: 2026, month: 12 })
  expect(states[2].carriedIn).toMatchObject({ from: { year: 2026, month: 11 }, cents: -700 })

  const months = salesByMonth(rows, states, today, { year: 2026, filtered: false })
  const [december, november] = months
  expect(december.carries).toEqual([
    { key: 'carry:eur:2026-12', label: 'Carried from November', cents: -700, currency: 'eur' },
  ])
  // The month's amount is its total with the carry; the prints are its own.
  expect(december.totals).toEqual([{ currency: 'eur', cents: 200 }])
  expect(saleCount(december.rows)).toEqual({ prints: 1, originals: 0 })
  expect(november.status).toEqual({ text: 'carried to December', tag: null })
  expect(november.totals).toEqual([{ currency: 'eur', cents: -700 }])
  // November's refund comes off where November went: the December payment.
  expect(refundText(rows[1], november.paymentMonth)).toBe(
    'refunded 10 Nov · taken off your December payment',
  )
  // To be paid: the open month with its carry.
  expect(toBePaid(states, today).totals).toEqual([{ currency: 'eur', cents: 200 }])
  // "Total in 2026" and You earned: the real rows, no carries.
  expect(saleTotals(rows)).toEqual([{ currency: 'eur', cents: 900 - 1200 + 500 + 1200 }])

  // The artist filter: no carry rows, and the amount is the shown rows'; statuses unchanged.
  const ana = rows.filter((r) => r.artistId === 'a2')
  const filtered = salesByMonth(ana, states, today, { year: 2026, filtered: true })
  expect(filtered).toHaveLength(1)
  expect(filtered[0]).toMatchObject({
    carries: [],
    totals: [{ currency: 'eur', cents: 900 }],
    status: { text: 'so far · to be paid in early January' },
  })

  // €0.00 carries too; a carry from another year says the year; it lands on the current month.
  const january = { year: 2027, month: 1 }
  const across = [
    row({ key: 'cut:item:z', year: 2026, month: 11, cents: 0, cutPct: 0 }),
    row({
      key: 'refund:item:y',
      kind: 'refund',
      year: 2026,
      month: 12,
      cents: -300,
      refunded: true,
    }),
  ]
  const acrossStates = monthStates(across, january)
  expect(acrossStates.map((s) => `${s.year}-${s.month}:${s.status}:${s.total}`)).toEqual([
    '2026-11:carried:0',
    '2026-12:carried:-300',
    '2027-1:open:-300',
  ])
  const thisYear = salesByMonth([], acrossStates, january, { year: 2027, filtered: false })
  expect(thisYear.map((m) => [m.label, m.carries[0]?.label])).toEqual([
    ['January 2027', 'Carried from December 2026'],
  ])
  const lastYear = salesByMonth(across, acrossStates, january, { year: 2026, filtered: false })
  expect(lastYear.map((m) => m.status.text)).toEqual([
    'carried to January 2027',
    'carried to December',
  ])
})

test('Q-GC5: the yearly prints count leaves out prints refunded since', () => {
  const paidBefore = { year: 2026, month: 10, paidAt: '2026-11-04T12:00:00Z', settled: false }
  const rows = [
    row({ key: 'cut:item:1', month: 10, quantity: 2, refunded: true, paid: paidBefore }),
    row({ key: 'refund:item:1', kind: 'refund', month: 11, cents: -1920, refunded: true }),
    row({ key: 'cut:item:2', month: 11, artistId: 'a2', artistName: 'Ana Kowalski' }),
    row({ key: 'cut:item:3', month: 12 }),
  ]
  // The month rows stay as built: October still lists its two prints.
  expect(saleCount(rows.filter((r) => r.month === 10))).toEqual({ prints: 2, originals: 0 })
  expect(saleCount(rows)).toEqual({ prints: 4, originals: 0 })
  // The year: 2 prints sold, of 2 artists (the refunded line's prints aren't counted).
  expect(soldCount(rows)).toEqual({ prints: 2, originals: 0 })
  expect(saleArtistCount(rows)).toBe(2)
  expect(saleArtistCount(rows.filter((r) => r.key !== 'cut:item:2'))).toBe(1)
  // The Home card says the same.
  expect(homeSales(rows, 2026)?.sold).toEqual({ prints: 2, originals: 0 })
})
