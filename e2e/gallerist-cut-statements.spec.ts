import { expect, test, type APIRequestContext } from '@playwright/test'

import { loadStatements } from '@/lib/galleristCut/statementList'
import { checkMarkPaid, readyToPay, statementsToCsv } from '@/lib/galleristCut/statementsView'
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
 * is skipped in e2e (SKIP_EMAILS). Fixed months in 2024, so the run never depends on today.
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

const statementOf = async (year: number, month: number) =>
  (await loadStatements()).find(
    (s) => s.gallerist.id === fx.galleristId && s.year === year && s.month === month,
  )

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
  expect(february).toMatchObject({ status: 'to-pay', prints: 2, totalCents: 2200, paid: null })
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

test('a refund after payment comes off the next statement; refunds above cuts aren’t payable', async () => {
  const [first] = await prisma.printOrderItem.findMany({
    where: { orderId: orderIds[0] },
    select: { id: true },
  })
  await prisma.printOrder.update({
    where: { id: orderIds[0] },
    data: { paymentStatus: 'refunded' },
  })
  await prisma.printOrderEvent.create({
    data: {
      orderId: orderIds[0],
      kind: 'admin_action',
      actor: 'system',
      message: 'Refund issued',
      at: new Date('2024-04-02T10:00:00Z'),
    },
  })

  // April holds only the refund: −€12.00, not payable.
  expect(await statementOf(2024, 4)).toMatchObject({
    status: 'negative',
    totalCents: -1200,
    prints: 0,
  })
  expect(
    (await pay(admin, { year: 2024, month: 4, totalCents: -1200, paidOn: '2024-05-05' })).status(),
  ).toBe(409)

  // A cut Done in April too: €20.00 − €12.00 = €8.00 to pay.
  const o = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 10000 },
  ])
  orderIds.push(o.orderId)
  await markLineDone(o.orderId, o.itemIds[0], new Date('2024-04-15T12:00:00Z'))
  const april = await statementOf(2024, 4)
  expect(april).toMatchObject({ status: 'to-pay', totalCents: 800, prints: 1 })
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
})
