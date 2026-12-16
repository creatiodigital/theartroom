import { expect, test, type BrowserContext } from '@playwright/test'

import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { madridDate } from '@/lib/galleristCut/statementsView'
import prisma from '@/lib/prisma'
import { ARTIST_ANSWER_HOURS, followUpArtistAsks } from '@/lib/uniqueSales/artistAnswer'
import { addDays } from '@/lib/uniqueSales/sale'
import { endOfDay } from '@/lib/uniqueSales/saleInput'
import { saleStageMessages } from '@/lib/uniqueSales/saleMail'

import {
  adminApi,
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin } from './plain-admin-helpers'
import { publicBody } from './public-body'
import {
  answerToken,
  approvedPiece,
  artistAnswers,
  BUYER,
  dayFromToday,
  pickup,
  PRICE,
  STREET,
  useSaleTerms,
} from './unique-sale-helpers'

/**
 * Every sale of an original starts by asking its artist (docs/unique-sales UQ18): Yes, it's available
 * (with the day it will be packed) or No. A link in their email opens a page that answers, without a
 * sign-in; it works for the latest ask only, until the deadline, once. One reminder after 24 hours; no
 * answer by the deadline releases the sale. What the artist is shown never has the pickup address, the
 * buyer or a gallerist's cut. No email leaves (SKIP_EMAILS): what each would say is read from its
 * renderer.
 */

test.describe.configure({ mode: 'serial' })

const CUT = 20
const SALES = '/api/admin/unique-pieces/sales'
const HOUR = 3_600_000

let fx: GalleristFixture
let artworkId: string
let owner: Awaited<ReturnType<typeof adminApi>>
let plainAdmin: Awaited<ReturnType<typeof signInAsPlainAdmin>>
let visitor: BrowserContext
let restoreTerms: () => Promise<void>

async function newSale() {
  await approvedPiece(artworkId)
  const res = await owner.request.post(SALES, {
    data: {
      artworkId,
      buyer: BUYER,
      priceCents: PRICE,
      shippingCents: 4350,
      deliveryMethod: 'courier',
      paymentMethod: 'bank_transfer',
    },
  })
  expect(res.status(), await res.text()).toBe(200)
  return ((await res.json()) as { id: string }).id
}

const stored = (id: string) =>
  prisma.uniqueSale.findUniqueOrThrow({
    where: { id },
    include: { events: { orderBy: { at: 'asc' } } },
  })
const pieceStatus = async () =>
  (
    await prisma.artwork.findUniqueOrThrow({
      where: { id: artworkId },
      select: { originalStatus: true },
    })
  ).originalStatus

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  restoreTerms = await useSaleTerms()
  fx = await setupGalleristFixture()
  artworkId = fx.managedArtworkId
  await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      published: true,
      galleristOriginalsCutPct: CUT,
      pickupAddress: pickup('PT'),
      pickupAddressUpdatedAt: new Date(),
    },
    select: { id: true },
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
  await visitor?.close()
  await teardownGalleristFixture(fx)
})

test('a sale starts by asking the artist: the piece Reserved, 48 hours to answer, no offer yet', async () => {
  const before = Date.now()
  const id = await newSale()
  const sale = await stored(id)
  expect(sale.status).toBe('awaiting_artist')
  expect(sale.offerValidUntil).toBeNull()
  expect(sale.artistAnswer).toBeNull()
  const asked = sale.artistAskedAt?.getTime() ?? 0
  expect(asked).toBeGreaterThanOrEqual(before - 1000)
  expect(sale.artistAnswerBy?.getTime()).toBe(asked + ARTIST_ANSWER_HOURS * HOUR)
  expect(await pieceStatus()).toBe('reserved')
  expect(sale.events.at(-1)?.message).toContain('asked to confirm')

  // The owner can't skip the artist: no offer, no payment, until they say yes.
  const paid = await owner.request.post(`${SALES}/${id}`, {
    data: { action: 'move', from: 'awaiting_artist', to: 'paid' },
  })
  expect(paid.status()).toBe(409)
})

test('the email’s page answers Yes with a pickup day; the offer’s 5 days start then', async () => {
  const id = await newSale()
  const token = await answerToken(id)
  const sale = await stored(id)

  const page = await visitor.newPage()
  await page.goto(`/original-sale/answer?token=${token}`)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toContainText('still available?')
  await expect(main).toContainText(formatDisplayPrice(sale.artistCents))
  // What it never says: where it is picked up, who buys it, a gallerist's cut.
  const html = await publicBody(visitor.request, `/original-sale/answer?token=${token}`)
  for (const secret of [
    STREET,
    BUYER.name,
    BUYER.email,
    BUYER.address.line1,
    formatDisplayPrice(sale.galleryCents),
  ]) {
    expect(html).not.toContain(secret)
  }
  expect((await main.innerText()).toLowerCase()).not.toContain('cut')

  // Before tomorrow is refused, by the page and by the server.
  await main.getByRole('button', { name: 'Yes, it’s available' }).click()
  const day = main.getByLabel('Packed and ready for pickup on')
  await expect(day).toHaveAttribute('min', dayFromToday(1))
  const today = await artistAnswers(visitor.request, id, 'available', madridDate())
  expect(today.status()).toBe(400)
  expect((await stored(id)).status).toBe('awaiting_artist')

  await day.fill(dayFromToday(3))
  const now = Date.now()
  await main.getByRole('button', { name: 'Send my answer' }).click()
  await expect(main).toContainText('Thank you')

  const after = await stored(id)
  expect(after).toMatchObject({ status: 'awaiting_payment', artistAnswer: 'available' })
  expect(after.pickupDate?.toISOString().slice(0, 10)).toBe(dayFromToday(3))
  expect(after.artistAnsweredAt?.getTime()).toBeGreaterThanOrEqual(now - 1000)
  expect(after.offerValidUntil?.toISOString()).toBe(
    endOfDay(madridDate(addDays(after.artistAnsweredAt as Date, 5))).toISOString(),
  )
  expect(after.events.at(-1)?.message).toContain('said it’s available')
  expect(await pieceStatus()).toBe('reserved')

  // Once: the link now says it was answered, and answers nothing more.
  await page.reload()
  await expect(main).toContainText('already answered')
  expect((await artistAnswers(visitor.request, id, 'not_available')).status()).toBe(409)
  expect((await stored(id)).status).toBe('awaiting_payment')
  await page.close()
})

test('No: the sale is released and the piece is Unavailable, for the artist to set back', async () => {
  const id = await newSale()
  expect((await artistAnswers(visitor.request, id, 'not_available')).status()).toBe(200)
  const sale = await stored(id)
  expect(sale).toMatchObject({ status: 'released', artistAnswer: 'not_available' })
  expect(sale.events.at(-1)?.message).toContain('not available')
  expect(await pieceStatus()).toBe('unavailable')
})

test('a link from an earlier ask, a changed one, or one past the deadline answers nothing', async () => {
  const id = await newSale()
  const first = await answerToken(id)

  // Only the super admin asks again: a new ask, new links, a new deadline.
  const refused = await plainAdmin.request.post(`${SALES}/${id}`, {
    data: { action: 'ask-artist' },
  })
  expect(refused.status()).toBe(403)
  await new Promise((resolve) => setTimeout(resolve, 5))
  const again = await owner.request.post(`${SALES}/${id}`, { data: { action: 'ask-artist' } })
  expect(again.status(), await again.text()).toBe(200)
  const second = await answerToken(id)
  expect(second).not.toBe(first)

  const send = (token: string) =>
    visitor.request.post('/api/original-sale/answer', {
      data: { token, answer: 'not_available' },
    })
  expect((await send(first)).status()).toBe(409)
  expect((await send(`${second.slice(0, -2)}xx`)).status()).toBe(404)
  const page = await visitor.newPage()
  await page.goto(`/original-sale/answer?token=${first}`)
  await expect(page.getByRole('main')).toContainText('newer email')

  await prisma.uniqueSale.update({
    where: { id },
    data: { artistAnswerBy: new Date(Date.now() - 1000) },
    select: { id: true },
  })
  expect((await send(second)).status()).toBe(409)
  await page.goto(`/original-sale/answer?token=${second}`)
  await expect(page.getByRole('main')).toContainText('time to answer has passed')
  expect((await stored(id)).status).toBe('awaiting_artist')
  await page.close()
})

test('one reminder after 24 hours; no answer by the deadline releases it, and the piece is Unavailable', async () => {
  const id = await newSale()
  const { artistAskedAt } = await stored(id)
  const asked = (artistAskedAt as Date).getTime()

  await followUpArtistAsks(new Date(asked + 23 * HOUR))
  expect((await stored(id)).artistRemindedAt).toBeNull()
  await followUpArtistAsks(new Date(asked + 25 * HOUR))
  const reminded = (await stored(id)).artistRemindedAt
  expect(reminded).not.toBeNull()
  // One only.
  await followUpArtistAsks(new Date(asked + 30 * HOUR))
  expect((await stored(id)).artistRemindedAt).toEqual(reminded)
  expect((await stored(id)).status).toBe('awaiting_artist')

  await followUpArtistAsks(new Date(asked + 49 * HOUR))
  const sale = await stored(id)
  expect(sale).toMatchObject({ status: 'released', artistAnswer: 'no_answer' })
  expect(sale.events.at(-1)?.message).toContain('didn’t answer')
  expect(await pieceStatus()).toBe('unavailable')

  // The hourly job is the gallery's: nobody else starts it.
  expect((await visitor.request.get('/api/cron/unique-sales')).status()).toBe(401)
})

test('who is told: the artist with the links, their gallerist without, the gallery when it answers', async () => {
  const id = await newSale()
  const ask = await saleStageMessages(id, 'ask')
  const artist = await prisma.user.findUniqueOrThrow({
    where: { id: fx.managedId },
    select: { email: true },
  })
  expect(ask.map(({ to }) => to)).toEqual([artist.email, fx.galleristEmail])
  const [toArtist, toGallerist] = ask
  expect(toArtist.html).toContain('/original-sale/answer?token=')
  expect(toGallerist.html).not.toContain('/original-sale/answer')
  for (const { html } of ask) {
    for (const secret of [STREET, BUYER.name, BUYER.email]) expect(html).not.toContain(secret)
  }

  await artistAnswers(visitor.request, id, 'available')
  const confirmed = await saleStageMessages(id, 'confirmed')
  expect(confirmed.map(({ to }) => to)).toEqual([artist.email, fx.galleristEmail])
  const alert = await saleStageMessages(id, 'gallery')
  expect(alert).toHaveLength(1)
  expect(alert[0].subject).toContain('Send the offer')
})
