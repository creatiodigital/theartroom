import { expect, test, type APIRequestContext } from '@playwright/test'

import { loadCutLedger } from '@/lib/galleristCut/ledger'
import { madridToday } from '@/lib/galleristCut/salesView'
import { loadStatements } from '@/lib/galleristCut/statementList'
import {
  checkMarkPaid,
  checkSettle,
  readyToPay,
  statementsToCsv,
  statementToCsv,
} from '@/lib/galleristCut/statementsView'
import prisma from '@/lib/prisma'

import { deleteCutOrders, markLineDone, placeCutOrder } from './gallerist-cut-helpers'
import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerist-cut GC4: Payouts › Gallerists. A closed month's cuts form a statement; Mark paid
 * (admin only) records exactly its lines (cuts, and refunds taken back), never twice, never a
 * statement that changed meanwhile or a month not over, and logs it. It moves no money; the email
 * is skipped in e2e (SKIP_EMAILS). Q-GC4: a closed month at €0.00 or below carries into the next,
 * which is payable only above zero and pays the carried rows too (never an earlier month still To
 * pay); a deactivated gallerist's negative balance is settled by hand (Settle…). Fixed months in
 * 2024, so the run never depends on today.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let admin: APIRequestContext
let gallerist: APIRequestContext
const closers: (() => Promise<void>)[] = []
const orderIds: string[] = []

const pay = (api: APIRequestContext, data: Record<string, unknown>) =>
  api.post('/api/admin/gallerist-statements', {
    data: {
      galleristId: fx.galleristId,
      currency: 'eur',
      method: 'sepa',
      reference: 'REF-1',
      invoiceNumber: '',
      ...data,
    },
  })

const settle = (api: APIRequestContext, data: Record<string, unknown>) =>
  api.post('/api/admin/gallerist-statements/settle', {
    data: {
      galleristId: fx.galleristId,
      currency: 'eur',
      settledOn: '2024-10-01',
      note: 'Wrote it off: one refund after they left.',
      ...data,
    },
  })

const mine = async () => (await loadStatements()).filter((s) => s.gallerist.id === fx.galleristId)

const statementOf = async (year: number, month: number) =>
  (await mine()).find((s) => s.year === year && s.month === month)

/** A line refunded to the buyer on `when` ("Refund issued", as the admin's refund logs it). */
async function refundOrder(orderId: string, when: string) {
  await prisma.printOrder.update({ where: { id: orderId }, data: { paymentStatus: 'refunded' } })
  await prisma.printOrderEvent.create({
    data: {
      orderId,
      kind: 'admin_action',
      actor: 'system',
      message: 'Refund issued',
      at: new Date(when),
    },
  })
}

/** A cut of `galleryCents` × 20 %, Done on `done`. */
async function doneCut(galleryCents: number, done: string) {
  const o = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents },
  ])
  orderIds.push(o.orderId)
  await markLineDone(o.orderId, o.itemIds[0], new Date(done))
  return { orderId: o.orderId, itemId: o.itemIds[0] }
}

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asAdmin = await adminApi(browser, baseURL)
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  admin = asAdmin.request
  gallerist = asGallerist.request
  closers.push(asAdmin.close, asGallerist.close)

  await prisma.user.update({ where: { id: fx.managedId }, data: { galleristCutPct: 20 } })
  const line = { artworkId: fx.managedArtworkId, artistUserId: fx.managedId }
  for (const [cents, done] of [
    [6000, '2024-02-10T12:00:00Z'], // €12.00, February
    [5000, '2024-02-20T12:00:00Z'], // €10.00, February
  ] as const) {
    const o = await placeCutOrder([{ ...line, galleryCents: cents }])
    orderIds.push(o.orderId)
    await markLineDone(o.orderId, o.itemIds[0], new Date(done))
  }
})

test.afterAll(async () => {
  try {
    await stopViewingAs(admin)
  } catch {
    // Not viewing as anyone.
  }
  for (const close of closers) await close()
  await deleteCutOrders(orderIds, [fx?.galleristId].filter(Boolean) as string[])
  await teardownGalleristFixture(fx)
})

test('only the admin sees statements or marks one paid', async () => {
  const body = { year: 2024, month: 2, totalCents: 2200, paidOn: '2024-03-05' }
  expect((await pay(gallerist, body)).status()).toBe(403)
  const page = await gallerist.get('/admin/payouts?view=gallerists', { maxRedirects: 0 })
  expect(page.status()).not.toBe(200)

  expect((await viewAs(admin, fx.galleristId)).status()).toBe(204)
  expect((await pay(admin, body)).status()).toBe(403)
  expect((await stopViewingAs(admin)).ok()).toBe(true)

  expect(await prisma.galleristStatement.count({ where: { galleristId: fx.galleristId } })).toBe(0)
})

test('Mark paid: checked, exactly the month’s lines, once, logged', async () => {
  const february = await statementOf(2024, 2)
  expect(february).toMatchObject({
    status: 'to-pay',
    sold: { prints: 2, originals: 0 },
    totalCents: 2200,
    paid: null,
  })
  expect(readyToPay([february!])?.title).toBe('1 February statement is ready to pay:')

  // Refused: a month not over, a total that changed, a bad method or day.
  const later = new Date().getFullYear() + 1
  expect(
    (await pay(admin, { year: later, month: 1, totalCents: 0, paidOn: '2024-03-05' })).status(),
  ).toBe(409)
  expect(
    (await pay(admin, { year: 2024, month: 2, totalCents: 2100, paidOn: '2024-03-05' })).status(),
  ).toBe(409)
  const badMethod = await pay(admin, {
    year: 2024,
    month: 2,
    totalCents: 2200,
    paidOn: '2024-03-05',
    method: 'cash',
  })
  expect(badMethod.status()).toBe(400)
  expect(await badMethod.json()).toEqual({ error: 'Choose how you paid.' })
  for (const paidOn of ['', '2024-02-30', '2024-01-31', '2999-01-01']) {
    expect((await pay(admin, { year: 2024, month: 2, totalCents: 2200, paidOn })).status()).toBe(
      400,
    )
  }
  expect(await prisma.galleristStatement.count({ where: { galleristId: fx.galleristId } })).toBe(0)

  const paid = await pay(admin, {
    year: 2024,
    month: 2,
    totalCents: 2200,
    paidOn: '2024-03-05',
    invoiceNumber: 'INV-7',
  })
  expect(paid.status()).toBe(200)
  expect(await paid.json()).toMatchObject({ emailed: true })

  const record = await prisma.galleristStatement.findFirstOrThrow({
    where: { galleristId: fx.galleristId, year: 2024, month: 2 },
    select: {
      totalCents: true,
      method: true,
      reference: true,
      invoiceNumber: true,
      paidAt: true,
      lines: { select: { kind: true, cents: true } },
    },
  })
  expect(record).toMatchObject({
    totalCents: 2200,
    method: 'sepa',
    reference: 'REF-1',
    invoiceNumber: 'INV-7',
    paidAt: new Date('2024-03-05T12:00:00Z'),
  })
  expect(record.lines.map((l) => `${l.kind}:${l.cents}`).sort()).toEqual(['cut:1000', 'cut:1200'])

  const audit = await prisma.auditEvent.findFirst({
    where: { action: 'gallerist.statement-paid', recordId: fx.galleristId },
    orderBy: { createdAt: 'desc' },
    select: { recordType: true, details: true },
  })
  expect(audit?.recordType).toBe('gallerist')
  expect(audit?.details).toMatchObject({
    statement: 'February 2024',
    amount: '€22.00',
    method: 'SEPA transfer',
    reference: 'REF-1',
    invoiceNumber: 'INV-7',
  })

  // Once only.
  expect(
    (await pay(admin, { year: 2024, month: 2, totalCents: 2200, paidOn: '2024-03-05' })).status(),
  ).toBe(409)
  expect(await statementOf(2024, 2)).toMatchObject({
    status: 'paid',
    paid: { method: 'sepa', reference: 'REF-1' },
  })
})

test('a refund after payment comes off the next statement; a negative month carries', async () => {
  const [first] = await prisma.printOrderItem.findMany({
    where: { orderId: orderIds[0] },
    select: { id: true },
  })
  await refundOrder(orderIds[0], '2024-04-02T10:00:00Z')

  // April holds only the refund: −€12.00, not payable; it carries into the current month.
  expect(await statementOf(2024, 4)).toMatchObject({
    status: 'carried',
    totalCents: -1200,
    sold: { prints: 0, originals: 0 },
    carriedTo: madridToday(),
    settle: null,
  })
  expect(
    (await pay(admin, { year: 2024, month: 4, totalCents: -1200, paidOn: '2024-05-05' })).status(),
  ).toBe(409)
  // The open month isn't listed for an active gallerist.
  const today = madridToday()
  expect(await statementOf(today.year, today.month)).toBeUndefined()

  // A cut Done in April too: €20.00 − €12.00 = €8.00 to pay.
  const o = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 10000 },
  ])
  orderIds.push(o.orderId)
  await markLineDone(o.orderId, o.itemIds[0], new Date('2024-04-15T12:00:00Z'))
  const april = await statementOf(2024, 4)
  expect(april).toMatchObject({
    status: 'to-pay',
    totalCents: 800,
    sold: { prints: 1, originals: 0 },
  })
  expect(statementsToCsv([april!]).split('\r\n')[1]).toMatch(/^2024-04,/)

  expect(
    (await pay(admin, { year: 2024, month: 4, totalCents: 800, paidOn: '2024-05-05' })).status(),
  ).toBe(200)
  const lines = await prisma.galleristStatementLine.findMany({
    where: { statement: { galleristId: fx.galleristId, year: 2024, month: 4 } },
    select: { kind: true, cents: true, orderItemId: true },
  })
  expect(lines.map((l) => `${l.kind}:${l.cents}`).sort()).toEqual(['cut:2000', 'refund:-1200'])
  expect(lines.find((l) => l.kind === 'refund')?.orderItemId).toBe(first.id)
  // February keeps what it paid.
  expect(await statementOf(2024, 2)).toMatchObject({ status: 'paid', totalCents: 2200 })
})

test('Q-GC4: carried months, payable only above zero, never sweeping an earlier To pay month', async () => {
  // May: a €5.00 cut, To pay, left unpaid on purpose.
  const may = await doneCut(2500, '2024-05-10T12:00:00Z')
  // June: February's €10.00 cut (paid) refunded: −€10.00.
  const [febItem] = await prisma.printOrderItem.findMany({
    where: { orderId: orderIds[1] },
    select: { id: true },
  })
  await refundOrder(orderIds[1], '2024-06-12T10:00:00Z')
  // July: a €4.00 cut. −€10.00 + €4.00 = −€6.00: still carried.
  const july = await doneCut(2000, '2024-07-05T12:00:00Z')

  expect(await statementOf(2024, 5)).toMatchObject({ status: 'to-pay', totalCents: 500 })
  expect(await statementOf(2024, 6)).toMatchObject({
    status: 'carried',
    totalCents: -1000,
    carriedIn: null,
    carriedTo: { year: 2024, month: 7 },
  })
  expect(await statementOf(2024, 7)).toMatchObject({
    status: 'carried',
    totalCents: -600,
    sold: { prints: 1, originals: 0 },
    carriedIn: { from: { year: 2024, month: 6 }, cents: -1000 },
    carriedTo: madridToday(),
  })
  for (const [month, totalCents] of [
    [6, -1000],
    [7, -600],
  ] as const) {
    const res = await pay(admin, { year: 2024, month, totalCents, paidOn: '2024-09-03' })
    expect(res.status()).toBe(409)
    expect(await res.json()).toEqual({ error: 'There’s nothing to pay on this statement.' })
  }

  // August: an €8.00 cut. −€6.00 + €8.00 = €2.00: payable, with the carried rows.
  const august = await doneCut(4000, '2024-08-20T12:00:00Z')
  const aug = await statementOf(2024, 8)
  expect(aug).toMatchObject({
    status: 'to-pay',
    totalCents: 200,
    sold: { prints: 1, originals: 0 },
    carriedIn: { from: { year: 2024, month: 7 }, cents: -600 },
  })
  expect((await statementOf(2024, 7))?.carriedTo).toEqual({ year: 2024, month: 8 })
  // Its CSV starts with the carry, so it adds up to the statement.
  const csv = statementToCsv(aug!).replace(/^﻿/, '').split('\r\n')
  expect(csv[1]).toBe(',Carried from July,,,,,,,-6.00,EUR,2024-08,')
  expect(csv.slice(1).reduce((sum, line) => sum + Number(line.split(',')[8]), 0)).toBeCloseTo(2)

  expect(
    (await pay(admin, { year: 2024, month: 8, totalCents: 200, paidOn: '2024-09-03' })).status(),
  ).toBe(200)
  const lines = await prisma.galleristStatementLine.findMany({
    where: { statement: { galleristId: fx.galleristId, year: 2024, month: 8 } },
    select: { kind: true, cents: true, orderItemId: true },
  })
  // The carried refund and July's cut, then August's: never May's, still To pay.
  expect(lines.map((l) => `${l.kind}:${l.cents}:${l.orderItemId}`).sort()).toEqual(
    [`refund:-1000:${febItem.id}`, `cut:400:${july.itemId}`, `cut:800:${august.itemId}`].sort(),
  )
  expect(lines.some((l) => l.orderItemId === may.itemId)).toBe(false)
  expect(await statementOf(2024, 5)).toMatchObject({ status: 'to-pay', totalCents: 500 })

  // After payment, the carried rows still show under their own months.
  const ledger = await loadCutLedger(fx.galleristId)
  const entry = (key: string) => ledger.find((e) => e.key === key)
  expect(entry(`refund:item:${febItem.id}`)).toMatchObject({
    month: 6,
    paid: { year: 2024, month: 8 },
  })
  expect(entry(`cut:item:${july.itemId}`)).toMatchObject({ month: 7, paid: { month: 8 } })
  expect(await statementOf(2024, 6)).toMatchObject({
    status: 'carried',
    carriedTo: { year: 2024, month: 7 },
  })
  expect(await statementOf(2024, 7)).toMatchObject({
    status: 'carried',
    totalCents: -600,
    carriedTo: { year: 2024, month: 8 },
  })
  expect(await statementOf(2024, 8)).toMatchObject({
    status: 'paid',
    totalCents: 200,
    carriedIn: { from: { year: 2024, month: 7 }, cents: -600 },
  })
})

test('Q-GC4: Settle… only for a deactivated gallerist with a negative balance', async () => {
  // September: August's €8.00 cut refunded after payment. Unpaid: May €5.00 − €8.00 = −€3.00.
  await refundOrder(orderIds[orderIds.length - 1], '2024-09-10T10:00:00Z')
  expect(await statementOf(2024, 9)).toMatchObject({ status: 'carried', totalCents: -800 })

  // Not the gallerist; not while they're active.
  expect((await settle(gallerist, { totalCents: -300 })).status()).toBe(403)
  const active = await settle(admin, { totalCents: -300 })
  expect(active.status()).toBe(409)
  expect((await mine()).some((s) => s.settle !== null)).toBe(false)

  await prisma.user.update({
    where: { id: fx.galleristId },
    data: { galleristStatus: 'deactivated', galleristStatusAt: new Date() },
  })
  // Deactivated: their open month is listed, and Settle… sits on their latest row.
  const rows = await mine()
  const today = madridToday()
  const latest = rows[0]
  expect(latest).toMatchObject({
    year: today.year,
    month: today.month,
    status: 'open',
    totalCents: -800,
    carriedIn: { from: { year: 2024, month: 9 } },
    settle: { balanceCents: -300 },
  })
  expect(rows.filter((s) => s.settle !== null)).toHaveLength(1)

  // Refused: a changed amount, no note, a note too long, a day after today.
  expect((await settle(admin, { totalCents: -200 })).status()).toBe(409)
  const noNote = await settle(admin, { totalCents: -300, note: '   ' })
  expect(noNote.status()).toBe(400)
  expect(await noNote.json()).toEqual({ error: 'Add a note: how you settled it.' })
  expect((await settle(admin, { totalCents: -300, note: 'x'.repeat(501) })).status()).toBe(400)
  expect((await settle(admin, { totalCents: -300, settledOn: '2999-01-01' })).status()).toBe(400)
  expect(
    await prisma.galleristStatement.count({
      where: { galleristId: fx.galleristId, method: 'settled' },
    }),
  ).toBe(0)

  const ok = await settle(admin, { totalCents: -300 })
  expect(ok.status()).toBe(200)
  const body = await ok.json()
  expect(body).toHaveProperty('id')
  expect(body).not.toHaveProperty('emailed')

  const record = await prisma.galleristStatement.findUniqueOrThrow({
    where: { id: body.id },
    select: {
      year: true,
      month: true,
      totalCents: true,
      method: true,
      reference: true,
      invoiceNumber: true,
      paidAt: true,
      lines: { select: { kind: true, cents: true } },
    },
  })
  // In the latest month with an unpaid row (September), every unpaid row as a line.
  expect(record).toMatchObject({
    year: 2024,
    month: 9,
    totalCents: -300,
    method: 'settled',
    reference: 'Wrote it off: one refund after they left.',
    invoiceNumber: null,
    paidAt: new Date('2024-10-01T12:00:00Z'),
  })
  expect(record.lines.map((l) => `${l.kind}:${l.cents}`).sort()).toEqual(['cut:500', 'refund:-800'])

  const audit = await prisma.auditEvent.findFirst({
    where: { action: 'gallerist.balance-settled', recordId: fx.galleristId },
    orderBy: { createdAt: 'desc' },
    select: { recordType: true, details: true },
  })
  expect(audit?.recordType).toBe('gallerist')
  expect(audit?.details).toEqual({
    statement: 'September 2024',
    amount: '−€3.00',
    note: 'Wrote it off: one refund after they left.',
  })

  // Settled: nothing left to settle, and May reads as carried into September.
  const after = await mine()
  expect(after.some((s) => s.settle !== null)).toBe(false)
  expect(after.find((s) => s.year === 2024 && s.month === 9)).toMatchObject({
    status: 'settled',
    totalCents: -300,
    carriedIn: { from: { year: 2024, month: 5 }, cents: 500 },
    paid: { method: 'settled', reference: 'Wrote it off: one refund after they left.' },
  })
  expect(after.find((s) => s.year === 2024 && s.month === 5)).toMatchObject({
    status: 'carried',
    carriedTo: { year: 2024, month: 9 },
  })
  // June to August are as they were.
  expect(after.find((s) => s.year === 2024 && s.month === 8)).toMatchObject({
    status: 'paid',
    totalCents: 200,
  })
  expect(after.find((s) => s.year === today.year && s.month === today.month)).toBeUndefined()
  expect((await settle(admin, { totalCents: 0 })).status()).toBe(409)
})

test('Mark paid’s fields, as the dialog checks them', () => {
  const feb = { year: 2024, month: 2 }
  const ok = checkMarkPaid(
    { method: 'wise', paidOn: '2024-03-01', reference: '  T-9 ', invoiceNumber: '' },
    feb,
    '2024-03-10',
  )
  expect(ok).toEqual({
    ok: true,
    method: 'wise',
    paidAt: new Date('2024-03-01T12:00:00Z'),
    reference: 'T-9',
    invoiceNumber: null,
  })
  expect(
    checkMarkPaid(
      { method: 'sepa', paidOn: '2024-03-11', reference: '', invoiceNumber: '' },
      feb,
      '2024-03-10',
    ),
  ).toEqual({ ok: false, error: 'Enter a day from the statement’s month to today.' })
  expect(
    checkMarkPaid(
      { method: 'sepa', paidOn: '2024-03-01', reference: 'x'.repeat(101), invoiceNumber: '' },
      feb,
      '2024-03-10',
    ).ok,
  ).toBe(false)

  // Settle…: a real day up to today and a note of at most 500 characters.
  expect(checkSettle({ settledOn: '2024-03-10', note: ' Paid back. ' }, '2024-03-10')).toEqual({
    ok: true,
    settledAt: new Date('2024-03-10T12:00:00Z'),
    note: 'Paid back.',
  })
  expect(checkSettle({ settledOn: '2024-03-11', note: 'x' }, '2024-03-10').ok).toBe(false)
  expect(checkSettle({ settledOn: '2024-02-30', note: 'x' }, '2024-03-10').ok).toBe(false)
  expect(checkSettle({ settledOn: '2024-03-01', note: 'x'.repeat(500) }, '2024-03-10').ok).toBe(
    true,
  )
})
