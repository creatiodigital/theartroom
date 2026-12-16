import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test'
import bcrypt from 'bcryptjs'

import { listArtistSales } from '@/lib/artistSales/listArtistSales'
import { loadCutLedger } from '@/lib/galleristCut/ledger'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { toSaleRow } from '@/lib/galleristCut/salesView'
import prisma from '@/lib/prisma'
import { deleteFromR2, r2ObjectExists, uploadToR2 } from '@/lib/r2'
import { addDays } from '@/lib/uniqueSales/sale'
import { documentsOf } from '@/lib/uniqueSales/saleFiles'
import { releaseEndedOffers } from '@/lib/uniqueSales/salePayment'

import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin, signInWithCredentials } from './plain-admin-helpers'
import {
  approvedPiece,
  artistSaysYes,
  BANK,
  BUYER,
  CITY,
  payByLink,
  PDF,
  pickup,
  PRICE,
  STREET,
  useSaleTerms,
} from './unique-sale-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * The sales of originals (docs/unique-sales UQ9–UQ13), through the app's own routes: who may change
 * one, what is frozen when it starts, what each stage needs, the two ways of paying, the artist's
 * payout and the gallerist's cut, and what nobody else learns. A throwaway artist with a throwaway
 * gallerist. Stripe is its test account; no email leaves (SKIP_EMAILS).
 */

test.describe.configure({ mode: 'serial' })

// Originals on sale to visitors while this runs (docs/unique-sales UQ16); the owner's value is put
// back after.
let restoreOriginalsSwitch: (() => Promise<void>) | undefined
test.beforeAll(async () => {
  restoreOriginalsSwitch = await putOriginalsOnSale()
})
test.afterAll(async () => {
  await restoreOriginalsSwitch?.()
})

const CUT = 20
const SALES = '/api/admin/unique-pieces/sales'

let fx: GalleristFixture
let artworkId: string
let owner: Awaited<ReturnType<typeof adminApi>>
let plainAdmin: Awaited<ReturnType<typeof signInAsPlainAdmin>>
let gallerist: Awaited<ReturnType<typeof signInAsGallerist>>
let galleristContext: BrowserContext
let artist: BrowserContext
let visitor: BrowserContext
let restoreTerms: () => Promise<void>

const freshPiece = (data: Record<string, unknown> = {}) => approvedPiece(artworkId, data)

const start = (data: Record<string, unknown> = {}, api = owner.request) =>
  api.post(SALES, {
    data: {
      artworkId,
      buyer: BUYER,
      priceCents: PRICE,
      shippingCents: 4350,
      deliveryMethod: 'courier',
      paymentMethod: 'bank_transfer',
      ...data,
    },
  })
/** A new sale of the piece, whatever happened to the one before, its artist's Yes given (UQ18). */
async function newSale(data: Record<string, unknown> = {}, piece: Record<string, unknown> = {}) {
  await freshPiece(piece)
  const res = await start(data)
  expect(res.status(), await res.text()).toBe(200)
  const { id } = (await res.json()) as { id: string }
  await artistSaysYes(owner.request, id)
  return id
}

const act = (id: string, data: Record<string, unknown>, api = owner.request) =>
  api.post(`${SALES}/${id}`, { data })
const move = (id: string, from: string, to: string, more: Record<string, unknown> = {}) =>
  act(id, { action: 'move', from, to, ...more })
const change = (id: string, data: Record<string, unknown>, api = owner.request) =>
  api.patch(`${SALES}/${id}`, { data })
const upload = (id: string, kind: string, buffer = PDF, api = owner.request, name = 'E2E.pdf') =>
  api.post(`${SALES}/${id}/documents`, {
    multipart: { kind, file: { name, mimeType: 'application/pdf', buffer } },
  })

const stored = (id: string) =>
  prisma.uniqueSale.findUniqueOrThrow({
    where: { id },
    omit: {
      galleristUserId: false,
      galleristCutPct: false,
      galleristCents: false,
      commissionSource: false,
    },
    include: { events: { orderBy: { at: 'asc' } } },
  })
const statusOfPiece = async () =>
  (
    await prisma.artwork.findUniqueOrThrow({
      where: { id: artworkId },
      select: { originalStatus: true },
    })
  ).originalStatus
const refusal = async (res: Awaited<ReturnType<typeof start>>) => ({
  status: res.status(),
  error: ((await res.json()) as { error?: string }).error,
})

/** Straight to a stage, as the stages themselves are tested apart. */
const put = (id: string, data: Record<string, unknown>) =>
  prisma.uniqueSale.update({ where: { id }, data, select: { id: true } })

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  restoreTerms = await useSaleTerms()
  fx = await setupGalleristFixture()
  artworkId = fx.managedArtworkId
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      password: await bcrypt.hash(password, 10),
      published: true,
      galleristOriginalsCutPct: CUT,
      pickupAddress: pickup('PT'),
      pickupAddressUpdatedAt: new Date(),
    },
    select: { email: true },
  })
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
  gallerist = await signInAsGallerist(browser, baseURL, fx)
  galleristContext = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  plainAdmin = await signInAsPlainAdmin(browser, baseURL)
  owner = await adminApi(browser, baseURL)
})

test.afterAll(async () => {
  await restoreTerms?.()
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await plainAdmin?.close()
  await gallerist?.close()
  await galleristContext?.close()
  await artist?.close()
  await visitor?.close()
  await teardownGalleristFixture(fx)
})

// ── Who ───────────────────────────────────────────────────────────────────

test('only the super admin starts a sale or changes one', async () => {
  const id = await newSale()
  const before = await stored(id)
  const others: [string, APIRequestContext][] = [
    ['a plain admin', plainAdmin.request],
    ['a gallerist', gallerist.request],
    ['the artist', artist.request],
    ['a visitor', visitor.request],
  ]
  for (const [who, api] of others) {
    for (const res of [
      await start({}, api),
      await change(id, { insuranceRef: 'SEC-1' }, api),
      await act(id, { action: 'move', from: 'awaiting_payment', to: 'paid' }, api),
      await act(id, { action: 'note', message: 'E2E' }, api),
      await act(id, { action: 'create-link' }, api),
      await act(id, { action: 'pay-by-stripe' }, api),
      await act(id, { action: 'paid-by-hand', method: 'SEPA' }, api),
      await upload(id, 'other', PDF, api),
    ]) {
      expect([401, 403], who).toContain(res.status())
    }
  }
  expect(await stored(id)).toEqual(before)
})

// ── Starting one ──────────────────────────────────────────────────────────

test('it freezes the price, the rate, the shares, the insurance and the piece, and reserves it', async () => {
  const id = await newSale()
  const sale = await stored(id)
  expect(sale).toMatchObject({
    source: 'manual',
    status: 'awaiting_payment',
    artistUserId: fx.managedId,
    priceCents: PRICE,
    commissionPct: 25,
    commissionSource: 'general',
    artistCents: 108_750,
    galleryCents: 36_250,
    insurancePct: 1,
    insuranceCents: 1_450,
    shippingCents: 4_350,
    vatCents: null,
    galleristUserId: null,
    galleristCents: null,
    conditionNote: 'E2E a small scratch, top left',
    buyerName: BUYER.name,
    buyerCountry: 'DE',
  })
  expect(sale.ref).toMatch(/^UP-\d{4,}$/)
  // Five days, to the end of the last one.
  expect(sale.offerValidUntil?.toISOString()).toBe(
    `${madridDate(addDays(new Date(), 5))}T23:59:59.000Z`,
  )
  expect(sale.piece).toMatchObject({ medium: 'Oil on linen', heightCm: 60, weightKg: 2.4 })
  expect(sale.events.map(({ toStatus, actorName }) => [toStatus, Boolean(actorName)])).toEqual([
    ['awaiting_artist', true],
    ['awaiting_payment', true],
  ])
  expect(await statusOfPiece()).toBe('reserved')

  // Whatever happens to the artwork and the rates afterwards.
  await prisma.artwork.update({
    where: { id: artworkId },
    data: {
      title: 'E2E renamed',
      weightKg: 99,
      conditionNote: 'E2E other',
      commissionPctOverride: 50,
      priceCents: 1_000,
    },
    select: { id: true },
  })
  const { updatedAt: _, ...after } = await stored(id)
  const { updatedAt: __, ...was } = sale
  expect(after).toEqual(was)
})

test("the piece's own commission is used, and marked as such", async () => {
  const id = await newSale({}, { commissionPctOverride: 12.5 })
  expect(await stored(id)).toMatchObject({
    commissionPct: 12.5,
    commissionSource: 'override',
    galleryCents: 18_125,
    artistCents: 126_875,
  })
})

test('one sale holds a piece: a second one is refused, also at the same moment', async () => {
  await freshPiece()
  const both = await Promise.all([start(), start()])
  expect(both.map((res) => res.status()).sort()).toEqual([200, 409])
  expect((await start()).status()).toBe(409)
  expect(await prisma.uniqueSale.count({ where: { artworkId } })).toBe(1)
})

test('a piece that isn’t approved, or not available, can’t be sold', async () => {
  for (const data of [
    { uniqueReview: 'submitted' },
    { uniqueEnabled: false },
    { originalStatus: 'unavailable' },
    { originalStatus: 'sold' },
  ]) {
    await freshPiece(data)
    expect((await start()).status(), JSON.stringify(data)).toBe(409)
  }
  expect(await prisma.uniqueSale.count({ where: { artworkId } })).toBe(0)
})

test('where the insurer doesn’t cover the shipment, only a delivery without the courier', async () => {
  await freshPiece({ shipFromAddress: pickup('CA') })
  const atHome = { buyer: { ...BUYER, country: 'CA' } }
  expect(await refusal(await start(atHome))).toEqual({
    status: 409,
    error: expect.stringContaining('insurer'),
  })
  const res = await start({ ...atHome, deliveryMethod: 'collect' })
  expect(res.status()).toBe(200)
  const sale = await stored(((await res.json()) as { id: string }).id)
  // Nobody insures what the buyer collects, and who carries the risk is written.
  expect(sale).toMatchObject({ insurancePct: null, insuranceCents: null })
  expect(sale.riskNote).toContain('The buyer carries the risk')
  await freshPiece({ shipFromAddress: null })
})

test('what the form sends is checked', async () => {
  await freshPiece()
  for (const data of [
    { buyer: { ...BUYER, name: ' ' } },
    { buyer: { ...BUYER, email: 'nobody' } },
    { buyer: { ...BUYER, country: 'XX' } },
    { priceCents: 0 },
    { priceCents: 10.5 },
    { shippingCents: -1 },
    { deliveryMethod: 'pigeon' },
    { paymentMethod: 'cash' },
  ]) {
    expect((await start(data)).status(), JSON.stringify(data)).toBe(400)
  }
  expect(await statusOfPiece()).toBe('available')
})

test('from an inquiry: it’s linked to the sale and ticked as handled', async () => {
  await freshPiece()
  const inquiry = await prisma.inquiry.create({
    data: { artworkId, name: BUYER.name, email: BUYER.email, message: 'E2E is it still there?' },
    select: { id: true },
  })
  const res = await start({ inquiryId: inquiry.id })
  expect(res.status()).toBe(200)
  const { id } = (await res.json()) as { id: string }
  expect((await stored(id)).source).toBe('inquiry')
  const after = await prisma.inquiry.findUniqueOrThrow({ where: { id: inquiry.id } })
  expect(after.saleId).toBe(id)
  expect(after.handledAt).not.toBeNull()
})

test('its condition photos are copied: the sale keeps them when the artwork loses its own', async () => {
  await freshPiece()
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  const url = await uploadToR2(`artworks/${artworkId}/e2e-front.jpg`, jpg, 'image/jpeg')
  await prisma.artworkMedia.create({
    data: { artworkId, kind: 'image', url, role: 'front', order: 0 },
  })
  try {
    const res = await start()
    expect(res.status(), await res.text()).toBe(200)
    const { id } = (await res.json()) as { id: string }
    const photos = (await stored(id)).conditionPhotos as { key: string; label: string }[]
    expect(photos).toEqual([{ key: expect.stringContaining(id), label: 'front' }])
    await prisma.artworkMedia.deleteMany({ where: { artworkId } })
    await deleteFromR2(url)
    expect(await r2ObjectExists(photos[0].key)).toBe(true)
    // Through the admin only, by a link that doesn't last.
    const open = (api: APIRequestContext) =>
      api.get(`${SALES}/${id}/file?photo=0`, { maxRedirects: 0 })
    expect((await open(plainAdmin.request)).status()).toBe(302)
    for (const api of [artist.request, gallerist.request, visitor.request]) {
      expect([401, 403]).toContain((await open(api)).status())
    }
  } finally {
    await prisma.artworkMedia.deleteMany({ where: { artworkId } })
    await deleteFromR2(url).catch(() => {})
  }
})

// ── The piece follows its sale ────────────────────────────────────────────

test('while a sale holds the piece, nobody changes its status or takes it off sale by hand', async () => {
  const id = await newSale()
  const { ref } = await stored(id)
  const save = async (unique: Record<string, unknown>) => {
    const { editVersion } = await prisma.artwork.findUniqueOrThrow({
      where: { id: artworkId },
      select: { editVersion: true },
    })
    return owner.request.put(`/api/artworks/${artworkId}`, { data: { editVersion, unique } })
  }
  for (const unique of [
    { originalStatus: 'available' },
    { originalStatus: 'sold' },
    { enabled: false },
  ]) {
    const res = await save(unique)
    expect(res.status(), JSON.stringify(unique)).toBe(409)
    expect(await res.text()).toContain(ref)
  }
  expect(await statusOfPiece()).toBe('reserved')

  // Released, it's available again, and The Art Room's to change.
  expect((await move(id, 'awaiting_payment', 'released')).status()).toBe(200)
  expect(await statusOfPiece()).toBe('available')
  expect((await save({ originalStatus: 'sold' })).status()).toBe(200)
})

// ── The stages ────────────────────────────────────────────────────────────

test('from the payment to the delivery, each stage needs what it needs', async () => {
  const id = await newSale()
  expect((await move(id, 'awaiting_payment', 'packing')).status()).toBe(409)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  expect(await statusOfPiece()).toBe('sold')
  // Fixed when the buyer pays: a cut changed later is for later sales.
  const cut = { galleristUserId: fx.galleristId, galleristCutPct: CUT, galleristCents: 7_250 }
  expect(await stored(id)).toMatchObject(cut)
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { galleristOriginalsCutPct: 5 },
    select: { id: true },
  })
  expect((await move(id, 'paid', 'packing')).status()).toBe(200)

  expect(await refusal(await move(id, 'packing', 'ready_for_pickup'))).toEqual({
    status: 409,
    error: expect.stringContaining('mark it as packed'),
  })
  // The artist packs it on their sale page: unique-sale-studio.spec.ts.
  await prisma.uniqueSale.update({
    where: { id },
    data: { packedAt: new Date() },
    select: { id: true },
  })
  expect(await refusal(await move(id, 'packing', 'ready_for_pickup'))).toEqual({
    status: 409,
    error: expect.stringContaining('Secursus reference'),
  })
  expect((await change(id, { insuranceRef: 'E2E-SEC-1' })).status()).toBe(200)
  expect((await move(id, 'packing', 'ready_for_pickup')).status()).toBe(200)
  // Ready for pickup, it keeps it.
  expect((await change(id, { insuranceRef: '' })).status()).toBe(409)

  expect((await refusal(await move(id, 'ready_for_pickup', 'shipped'))).error).toContain('tracking')
  expect((await change(id, { carrier: 'E2E courier', trackingRef: 'E2E-TR-1' })).status()).toBe(200)
  expect((await refusal(await move(id, 'ready_for_pickup', 'shipped'))).error).toContain('invoice')
  expect((await upload(id, 'buyer_invoice')).status()).toBe(200)
  expect((await move(id, 'ready_for_pickup', 'shipped')).status()).toBe(200)

  // Somebody else's page, opened before.
  expect((await move(id, 'ready_for_pickup', 'shipped')).status()).toBe(409)
  expect((await move(id, 'shipped', 'delivered', { deliveredOn: '2020-01-01' })).status()).toBe(400)
  expect((await move(id, 'shipped', 'delivered')).status()).toBe(200)
  const sale = await stored(id)
  const window = sale.returnsUntil!.getTime() - sale.deliveredAt!.getTime()
  expect(window).toBeGreaterThanOrEqual(14 * 86_400_000)
  expect(window).toBeLessThan(15.2 * 86_400_000)
  expect(sale).toMatchObject(cut)

  expect(sale.events.filter(({ toStatus }) => toStatus).map(({ toStatus }) => toStatus)).toEqual([
    'awaiting_artist',
    'awaiting_payment',
    'paid',
    'packing',
    'ready_for_pickup',
    'shipped',
    'delivered',
  ])
  // Each line signed by whoever did it: the owner, the artist for their own answer (UQ18), and the
  // gallery itself for the certificate and the letter it made at payment (UQ20).
  const signers = sale.events.map(({ actor, actorName, kind }) => [
    actor.split(':')[0],
    Boolean(actorName),
    kind === 'document' && actor === 'system',
  ])
  expect(signers.filter(([who]) => who === 'system')).toEqual([['system', true, true]])
  expect(signers.filter(([who]) => who !== 'system')).toEqual([
    ['admin', true, false],
    ['artist', true, false],
    ...Array(sale.events.length - 3).fill(['admin', true, false]),
  ])
  const logged = await prisma.auditEvent.count({
    where: { recordId: artworkId, action: 'sale.move' },
  })
  expect(logged).toBeGreaterThanOrEqual(5)
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { galleristOriginalsCutPct: CUT },
    select: { id: true },
  })
})

test('what the buyer paid for can’t change after the payment', async () => {
  const id = await newSale()
  // Before it: the shipping, and a delivery without insurance.
  expect((await change(id, { shippingCents: 6_000, deliveryMethod: 'collect' })).status()).toBe(200)
  expect(await stored(id)).toMatchObject({
    shippingCents: 6_000,
    insuranceCents: null,
    riskNote: expect.stringContaining('risk'),
  })
  expect((await change(id, { deliveryMethod: 'courier' })).status()).toBe(200)
  expect(await stored(id)).toMatchObject({ insurancePct: 1, insuranceCents: 1_450, riskNote: null })
  // The price never.
  await change(id, { priceCents: 1, artistCents: 1, commissionPct: 0, status: 'paid' })
  expect(await stored(id)).toMatchObject({ priceCents: PRICE, status: 'awaiting_payment' })

  await move(id, 'awaiting_payment', 'paid')
  for (const data of [
    { shippingCents: 1 },
    { deliveryMethod: 'collect' },
    { offerValidUntil: '2030-01-01' },
  ]) {
    expect((await change(id, data)).status(), JSON.stringify(data)).toBe(409)
  }
})

// ── Paying ────────────────────────────────────────────────────────────────

test('a payment link is paid once, for its amount, and sells the piece', async () => {
  const id = await newSale()
  expect((await act(id, { action: 'create-link' })).status()).toBe(200)
  const linked = await stored(id)
  expect(linked.paymentMethod).toBe('stripe_link')
  expect(linked.stripePaymentLinkUrl).toMatch(/^https:\/\/(buy|checkout)\.stripe\.com\//)
  // Its amount is the sale's: closed before anything changes.
  expect((await change(id, { shippingCents: 1 })).status()).toBe(409)
  expect((await act(id, { action: 'create-link' })).status()).toBe(409)

  const amount = PRICE + 4_350
  const payment = { id: `pi_e2e_${fx.tag}_1`, saleId: id, amount }
  const orders = await prisma.printOrder.count({ where: { paymentIntentId: payment.id } })
  expect(await payByLink(visitor.request, payment)).toBe(200)
  // Stripe repeats itself.
  expect(await payByLink(visitor.request, payment)).toBe(200)
  const sale = await stored(id)
  expect(sale).toMatchObject({
    status: 'paid',
    paymentIntentId: payment.id,
    galleristCents: 7_250,
  })
  expect(sale.events.filter(({ kind, toStatus }) => kind === 'payment' && toStatus)).toHaveLength(1)
  expect(await statusOfPiece()).toBe('sold')
  expect(await prisma.printOrder.count({ where: { paymentIntentId: payment.id } })).toBe(orders)
  // The certificate and the letter, made once (UQ20).
  expect(((sale.documents ?? []) as { kind: string }[]).map(({ kind }) => kind).sort()).toEqual([
    'certificate',
    'thank_you_letter',
  ])
})

test('a payment that doesn’t match its sale is written down and changes nothing', async () => {
  const id = await newSale()
  const other = { id: `pi_e2e_${fx.tag}_2`, saleId: id, amount: 100 }
  await payByLink(visitor.request, other)
  await payByLink(visitor.request, other)
  await payByLink(visitor.request, {
    id: `pi_e2e_${fx.tag}_3`,
    saleId: id,
    amount: PRICE + 4_350,
    currency: 'usd',
  })
  let sale = await stored(id)
  expect(sale.status).toBe('awaiting_payment')
  expect(sale.events.filter(({ actor }) => actor === 'stripe')).toHaveLength(2)

  // Released meanwhile: the money is on the record, the piece stays available.
  await move(id, 'awaiting_payment', 'released')
  await payByLink(visitor.request, {
    id: `pi_e2e_${fx.tag}_4`,
    saleId: id,
    amount: PRICE + 4_350,
  })
  sale = await stored(id)
  expect(sale.status).toBe('released')
  expect(sale.paymentIntentId).toBeNull()
  expect(sale.events.slice(-1)[0].message).toContain('wasn’t waiting')
  expect(await statusOfPiece()).toBe('available')
})

test('a payment that only started, or failed, moves nothing', async () => {
  const id = await newSale()
  for (const type of [
    'payment_intent.payment_failed',
    'payment_intent.amount_capturable_updated',
  ]) {
    await payByLink(visitor.request, {
      id: `pi_e2e_${fx.tag}_5`,
      saleId: id,
      amount: PRICE + 4_350,
      type,
    })
  }
  expect((await stored(id)).status).toBe('awaiting_payment')
})

// ── Documents ─────────────────────────────────────────────────────────────

test('an offer nobody paid ends by itself, and the piece is available again', async () => {
  // Long ago, so that no other sale in this database is past its day.
  const lastDay = new Date('2001-03-10T22:59:59Z')
  const before = new Date('2001-03-10T20:00:00Z')
  const after = new Date('2001-03-11T09:00:00Z')

  const id = await newSale()
  await put(id, { offerValidUntil: lastDay })
  await releaseEndedOffers(before)
  expect((await stored(id)).status).toBe('awaiting_payment')
  await releaseEndedOffers(after)
  const ended = await stored(id)
  expect(ended.status).toBe('released')
  expect(ended.events.slice(-1)[0]).toMatchObject({
    actor: 'system',
    fromStatus: 'awaiting_payment',
    toStatus: 'released',
    message: 'The offer ended without a payment. The piece is Available again.',
  })
  expect(await statusOfPiece()).toBe('available')

  // Paid in time, it has no end.
  const paid = await newSale()
  expect((await move(paid, 'awaiting_payment', 'paid')).status()).toBe(200)
  await put(paid, { offerValidUntil: lastDay })
  await releaseEndedOffers(after)
  expect((await stored(paid)).status).toBe('paid')
  expect(await statusOfPiece()).toBe('sold')
})

test('documents are private, invoices are PDFs, and a replaced one is kept', async () => {
  const id = await newSale()
  expect((await upload(id, 'buyer_invoice', Buffer.from('<html>'))).status()).toBe(400)
  expect((await upload(id, 'contract')).status()).toBe(400)
  // No sale, no invoice from the artist.
  expect((await upload(id, 'artist_invoice')).status()).toBe(409)
  expect((await upload(id, 'buyer_invoice', PDF, owner.request, 'E2E-first.pdf')).status()).toBe(
    200,
  )
  expect((await upload(id, 'buyer_invoice', PDF, owner.request, 'E2E-second.pdf')).status()).toBe(
    200,
  )
  const documents = documentsOf((await stored(id)).documents)
  expect(documents.map(({ kind, name }) => [kind, name])).toEqual([
    ['other', 'Replaced: E2E-first.pdf'],
    ['buyer_invoice', 'E2E-second.pdf'],
  ])
  const open = (api: APIRequestContext) =>
    api.get(`${SALES}/${id}/file?document=${documents[1].id}`, { maxRedirects: 0 })
  expect((await open(plainAdmin.request)).status()).toBe(302)
  for (const api of [artist.request, gallerist.request, visitor.request]) {
    expect([401, 403]).toContain((await open(api)).status())
  }
  // The key itself is in no answer.
  const page = await (await owner.request.get(`/admin/unique-pieces/sales/${id}`)).text()
  expect(page).not.toContain(documents[1].key)
})

// ── The artist's share, and the gallerist's ───────────────────────────────

const ledgerOf = async (id: string) =>
  (await loadCutLedger(fx.galleristId)).filter(({ line }) => line.saleId === id)

/** Delivered, with its window closed `daysAgo`, as if those days had passed. */
async function delivered(daysAgo: number) {
  const id = await newSale()
  await move(id, 'awaiting_payment', 'paid')
  const returnsUntil = addDays(new Date(), -daysAgo)
  await put(id, { status: 'delivered', deliveredAt: addDays(returnsUntil, -14), returnsUntil })
  return id
}

test('the artist is paid once, after the return window and with their invoice', async () => {
  const id = await delivered(-3)
  const byHand = () => act(id, { action: 'paid-by-hand', method: 'SEPA', reference: 'E2E-REF' })
  expect((await upload(id, 'artist_invoice')).status()).toBe(200)
  expect((await refusal(await byHand())).error).toContain('return window')
  expect(await ledgerOf(id)).toEqual([])

  await put(id, { returnsUntil: addDays(new Date(), -1), artistInvoiceAt: null })
  expect((await refusal(await byHand())).error).toContain('artist’s invoice')
  expect((await act(id, { action: 'pay-by-stripe' })).status()).toBe(409)
  expect(await ledgerOf(id)).toEqual([])

  await put(id, { artistInvoiceAt: new Date() })
  expect((await act(id, { action: 'paid-by-hand', method: ' ' })).status()).toBe(400)
  // Not connected to Stripe.
  expect((await refusal(await act(id, { action: 'pay-by-stripe' }))).error).toContain('by hand')
  const twice = await Promise.all([byHand(), byHand()])
  expect(twice.map((res) => res.status()).sort()).toEqual([200, 409])
  const sale = await stored(id)
  expect(sale).toMatchObject({ status: 'artist_paid', artistTransferId: null })
  expect(sale.events.filter(({ toStatus }) => toStatus === 'artist_paid')).toHaveLength(1)
  expect(sale.events.slice(-1)[0].message).toContain('E2E-REF')
  expect((await act(id, { action: 'pay-by-stripe' })).status()).toBe(409)
  expect(
    await prisma.auditEvent.count({ where: { recordId: artworkId, action: 'sale.payout' } }),
  ).toBe(1)
})

test('a payment Stripe refuses gives the artist’s share back to be paid', async () => {
  const id = await delivered(1)
  await put(id, { artistInvoiceAt: new Date() })
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { stripeAccountId: 'acct_e2e_nobody', stripeOnboardingComplete: true },
    select: { id: true },
  })
  try {
    expect(await refusal(await act(id, { action: 'pay-by-stripe' }))).toEqual({
      status: 502,
      error: expect.stringContaining('hasn’t been paid'),
    })
    expect(await stored(id)).toMatchObject({ status: 'delivered', artistPaidAt: null })

    // One that got no answer may have gone out: it can't be paid by hand as well.
    await put(id, { artistPaidAt: new Date() })
    for (const action of ['paid-by-hand', 'pay-by-stripe']) {
      expect((await refusal(await act(id, { action, method: 'SEPA' }))).error).toContain(
        'on its way',
      )
    }
  } finally {
    await prisma.user.update({
      where: { id: fx.managedId },
      data: { stripeAccountId: null, stripeOnboardingComplete: false },
      select: { id: true },
    })
  }
})

test('the gallerist’s cut counts from the same moment, with the split and never the buyer', async () => {
  const id = await delivered(1)
  expect(await ledgerOf(id)).toEqual([])
  await put(id, { artistInvoiceAt: new Date() })
  const [entry, ...more] = await ledgerOf(id)
  expect(more).toEqual([])
  expect(entry).toMatchObject({
    kind: 'cut',
    cents: 7_250,
    cutPct: CUT,
    edition: { kind: 'original' },
    split: { priceCents: PRICE, commissionPct: 25, commissionCents: 36_250, artistCents: 108_750 },
  })
  const row = JSON.stringify(toSaleRow(entry))
  expect(row).not.toContain(BUYER.name)
  expect(row).not.toContain(BUYER.email)

  // What the browser receives has more than what it shows.
  const sent = await (await gallerist.request.get('/gallerist/sales')).text()
  for (const secret of [BUYER.name, BUYER.email, BUYER.address.line1, STREET, CITY]) {
    expect(sent).not.toContain(secret)
  }
  expect(sent).toContain('108750')
  const page = await galleristContext.newPage()
  await page.goto('/gallerist/sales')
  // The line for phones is there too, hidden.
  await expect(page.getByText('artist earns €1,087.50').first()).toBeVisible()
  await page.close()
})

// ── What nobody else learns ───────────────────────────────────────────────

test('the artist never learns of the gallerist’s cut', async () => {
  const id = await delivered(1)
  await put(id, { artistInvoiceAt: new Date() })
  expect(JSON.stringify(await listArtistSales(fx.managedId))).not.toMatch(/galleristC/)
  for (const path of ['/dashboard', '/dashboard/sales', `/api/artworks/${artworkId}`]) {
    const text = await (await artist.request.get(path)).text()
    expect(text, path).not.toMatch(/galleristCents|galleristCutPct|originalsCut/i)
    expect(text, path).not.toContain('72.50')
    expect(text, path).not.toContain(BUYER.email)
  }
})

test('another admin reads a sale without its address, its own rate or the bank details', async () => {
  const id = await newSale({}, { commissionPctOverride: 12.5 })
  const read = async (api: APIRequestContext) => {
    const res = await api.get(`/admin/unique-pieces/sales/${id}`)
    return { status: res.status(), text: await res.text() }
  }
  const admin = await read(plainAdmin.request)
  expect(admin.status).toBe(200)
  expect(admin.text).toContain(BUYER.email)
  for (const secret of [STREET, CITY, BANK.iban, 'commissionSource', 'override']) {
    expect(admin.text, secret).not.toContain(secret)
  }
  const mine = await read(owner.request)
  expect(mine.text).toContain(CITY)
  expect(mine.text).toContain(BANK.iban)
  // Not even here: the street is for the courier.
  expect(mine.text).not.toContain(STREET)
  for (const api of [artist.request, gallerist.request, visitor.request]) {
    const text = await (await api.get(`/admin/unique-pieces/sales/${id}`)).text()
    expect(text).not.toContain(BUYER.email)
  }
  const list = await (await plainAdmin.request.get('/admin/unique-pieces?tab=open')).text()
  expect(list).toContain(BUYER.name)
  expect(list).not.toContain(CITY)
})

// ── Inquiries ─────────────────────────────────────────────────────────────

test('an inquiry is kept, and only admins see it or tick it', async () => {
  await freshPiece()
  const { slug } = await prisma.artwork.findUniqueOrThrow({
    where: { id: artworkId },
    select: { slug: true },
  })
  const sent = await visitor.request.post('/api/inquire', {
    data: {
      fullName: BUYER.name,
      email: BUYER.email,
      phone: BUYER.phone,
      message: 'E2E could I see it?',
      artworkSlug: slug,
      about: 'original',
      deliveryCountry: BUYER.country,
      deliveryCity: BUYER.address.city,
    },
  })
  expect(sent.status()).toBe(200)
  const inquiry = await prisma.inquiry.findFirstOrThrow({ where: { artworkId } })
  expect(inquiry).toMatchObject({
    name: BUYER.name,
    email: BUYER.email,
    about: 'original',
    artworkStatusAtInquiry: 'available',
    handledAt: null,
  })
  const tick = (api: APIRequestContext) =>
    api.patch(`/api/admin/inquiries/${inquiry.id}`, { data: { handled: true } })
  for (const api of [artist.request, gallerist.request, visitor.request]) {
    expect([401, 403]).toContain((await tick(api)).status())
    expect([401, 403]).toContain((await api.get('/api/admin/inquiries/count')).status())
  }
  expect((await tick(plainAdmin.request)).status()).toBe(200)
  const after = await prisma.inquiry.findUniqueOrThrow({ where: { id: inquiry.id } })
  expect(after.handledAt).not.toBeNull()
})
