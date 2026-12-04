import { expect, test, type APIRequestContext } from '@playwright/test'

import { loadCutLedger } from '@/lib/galleristCut/ledger'
import {
  galleristSalesToCsv,
  monthStatus,
  refundText,
  salesByMonth,
  salePrints,
  saleTotals,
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
 * nothing; nothing new goes into a month already paid. A gallerist reads only their own cuts, and
 * never the buyer, the sale price or the artist's earnings.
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
    statement: { year: 2024, month: 3 },
  })
  // March is paid: the late cut waits for April's statement.
  expect(byKey.get(`cut:item:${late.itemId}`)).toMatchObject({
    year: 2024,
    month: 4,
    cents: 1000,
    statement: null,
  })
  // Paid, then refunded: the cut stays where it was paid, and comes off in May.
  expect(byKey.get(`cut:item:${refundedAfter.itemId}`)).toMatchObject({
    month: 3,
    cents: 800,
    statement: { month: 3 },
  })
  expect(byKey.get(`refund:item:${refundedAfter.itemId}`)).toMatchObject({
    kind: 'refund',
    year: 2024,
    month: 5,
    cents: -800,
    statement: null,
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

test('the page’s months, To be paid, refund line and CSV', () => {
  const row = (over: Partial<GalleristSaleRow>): GalleristSaleRow => ({
    key: 'cut:item:1',
    kind: 'cut',
    artistId: 'a1',
    artistName: 'Tomás Rivera',
    deliveredAt: '2026-11-18T10:00:00Z',
    refundedAt: null,
    year: 2026,
    month: 12,
    paidAt: null,
    quantity: 1,
    cutPct: 20,
    cents: 960,
    currency: 'eur',
    artworkTitle: 'Night Garden I',
    artworkImageUrl: null,
    edition: { kind: 'limited', numbers: [3], editionSize: 25, variantName: 'Medium' },
    ...over,
  })
  const today = { year: 2026, month: 12 }
  const rows = [
    row({ key: 'cut:item:1' }),
    row({
      key: 'refund:item:2',
      kind: 'refund',
      cents: -1820,
      refundedAt: '2026-12-09T10:00:00Z',
    }),
    row({ key: 'cut:item:2', month: 11, cents: 1820, paidAt: '2026-12-05T09:00:00Z' }),
    row({ key: 'cut:item:3', month: 11, cents: 1200, quantity: 2, paidAt: '2026-12-05T09:00:00Z' }),
  ]

  const months = salesByMonth(rows)
  expect(months.map((m) => m.label)).toEqual(['December 2026', 'November 2026'])
  expect(monthStatus(months[0], today)).toBe('so far · to be paid in early January')
  expect(monthStatus(months[1], today)).toBe('Paid 5 Dec')
  // A refund row is money only: one print in December, three in November.
  expect(salePrints(months[0].rows)).toBe(1)
  expect(salePrints(months[1].rows)).toBe(3)
  expect(saleTotals(months[0].rows)).toEqual([{ currency: 'eur', cents: 960 - 1820 }])
  expect(refundText(rows[1])).toBe('refunded 9 Dec · taken off your December payment')

  expect(toBePaid(rows, today)).toEqual({
    totals: [{ currency: 'eur', cents: 960 - 1820 }],
    caption: 'December so far, paid in early January',
    short: 'Early January',
  })
  // Early in a month, the month before is still to be paid too.
  expect(toBePaid([row({ month: 11 }), row({ key: 'cut:item:9' })], today).caption).toBe(
    'November, paid in early December · December so far, paid in early January',
  )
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
  }
})
