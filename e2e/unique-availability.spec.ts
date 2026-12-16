import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'
import { uniqueStatusOf } from '@/lib/uniqueSales/piece'
import { publicPriceCents, publicStatusOf } from '@/lib/uniqueSales/publicOriginal'

import { seedCookieConsent } from './consent-helpers'
import {
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { publicBody } from './public-body'
import { signInWithCredentials } from './plain-admin-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * "Available for sale", the artist's own switch on an original on sale (owner, 2026-12-14): off, a
 * piece people could buy at once says "Sold out" and has no price, one with only Inquire to buy keeps
 * that button, and both keep their page. Changes no setting of the site: the price here is far under
 * any Buy original cap.
 */

test.describe.configure({ mode: 'default' })

// Originals on sale to visitors while this runs (docs/unique-sales UQ16); the owner's value is put
// back after.
let restoreOriginalsSwitch: (() => Promise<void>) | undefined
test.beforeAll(async () => {
  restoreOriginalsSwitch = await putOriginalsOnSale()
})
test.afterAll(async () => {
  await restoreOriginalsSwitch?.()
})

const PRICE = 45_700
const PRICE_SPELLINGS = ['€457', '45700']

let fx: GalleristFixture
let id: string
let slug: string
let artist: BrowserContext
let gallerist: BrowserContext
let owner: BrowserContext

const set = (data: Record<string, unknown> = {}, artworkId: string = id) =>
  prisma.artwork.update({
    where: { id: artworkId },
    data: {
      uniqueEnabled: true,
      uniqueReview: 'approved',
      uniqueApprovedAt: new Date(),
      priceCents: PRICE,
      buyNowShown: true,
      originalStatus: 'available',
      printEnabled: false,
      printPriceCents: null,
      ...data,
    },
    select: { id: true },
  })

const stored = () =>
  prisma.artwork.findUniqueOrThrow({
    where: { id },
    select: {
      uniqueEnabled: true,
      uniqueReview: true,
      priceCents: true,
      originalStatus: true,
      buyNowShown: true,
    },
  })

const change = (api: APIRequestContext, available: unknown, artworkId: string = id) =>
  api.post(`/api/artworks/${artworkId}/availability`, { data: { available } })

const freeEditor = () => prisma.editLock.deleteMany({ where: { recordId: id } })

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      password: await bcrypt.hash(password, 10),
      published: true,
      pickupAddress: { city: 'E2E Porto', country: 'PT' },
      pickupAddressUpdatedAt: new Date(),
    },
    select: { email: true },
  })
  slug = (
    await prisma.artwork.update({
      where: { id },
      data: {
        title: `Shoal ${fx.tag}`,
        featured: true,
        imageUrl: `https://example.invalid/${id}.webp`,
      },
      select: { slug: true },
    })
  ).slug
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
  gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
  // The session globalSetup saved.
  owner = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
})

test.afterAll(async () => {
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await artist?.close()
  await gallerist?.close()
  await teardownGalleristFixture(fx)
})

// ── Who changes it ────────────────────────────────────────────────────────

test('the artist switches it off and on again, and it needs no new approval', async () => {
  await set()
  const off = await change(artist.request, false)
  expect(off.status(), await off.text()).toBe(200)
  expect(await stored()).toEqual({
    uniqueEnabled: true,
    uniqueReview: 'approved',
    priceCents: PRICE,
    originalStatus: 'unavailable',
    buyNowShown: true,
  })
  const log = await prisma.auditEvent.findFirst({
    where: { recordId: id, action: 'original.status' },
    orderBy: { createdAt: 'desc' },
    select: { details: true },
  })
  expect(log?.details).toEqual({ status: 'available → unavailable' })

  expect((await change(artist.request, true)).status()).toBe(200)
  expect(await stored()).toMatchObject({ originalStatus: 'available', uniqueReview: 'approved' })
})

test('their gallerist can too, nobody else', async ({ request }) => {
  await set()
  expect((await change(gallerist.request, false)).status()).toBe(200)
  expect(await stored()).toMatchObject({ originalStatus: 'unavailable' })

  await set()
  expect((await change(request, false)).status()).toBe(401)
  await set({}, fx.outsideArtworkId)
  expect((await change(artist.request, false, fx.outsideArtworkId)).status()).toBe(403)
  expect((await change(gallerist.request, false, fx.outsideArtworkId)).status()).toBe(403)
  const other = await prisma.artwork.findUnique({
    where: { id: fx.outsideArtworkId },
    select: { originalStatus: true },
  })
  expect(other?.originalStatus).toBe('available')
})

test('a reserved or sold piece stays as it is, and so does one that is not on sale', async () => {
  for (const originalStatus of ['reserved', 'sold']) {
    await set({ originalStatus })
    for (const available of [true, false]) {
      expect((await change(artist.request, available)).status(), originalStatus).toBe(409)
    }
    expect(await stored()).toMatchObject({ originalStatus })
  }
  for (const data of [{ uniqueReview: 'draft' }, { uniqueEnabled: false }]) {
    await set(data)
    expect((await change(artist.request, false)).status()).toBe(409)
    expect(await stored()).toMatchObject({ originalStatus: 'available' })
  }
  await set()
  expect((await change(artist.request, 'no')).status()).toBe(400)
})

test('The Art Room sets it with the others, and taking a piece off sale clears it', async () => {
  await set()
  const save = (unique: Record<string, unknown>) =>
    owner.request.put(`/api/artworks/${id}`, { data: { title: `Shoal ${fx.tag}`, unique } })
  await freeEditor()
  expect((await save({ originalStatus: 'unavailable' })).status()).toBe(200)
  expect(await stored()).toMatchObject({ originalStatus: 'unavailable' })

  // Sent for approval again one day, it starts as available.
  expect((await save({ enabled: false })).status()).toBe(200)
  expect(await stored()).toMatchObject({ uniqueEnabled: false, originalStatus: 'available' })
  await set({ originalStatus: 'sold' })
  expect((await save({ enabled: false })).status()).toBe(200)
  expect(await stored()).toMatchObject({ originalStatus: 'sold' })
})

// ── The price while someone is buying it ──────────────────────────────────

test('nobody changes the price of a piece being bought or sold, not even The Art Room', async () => {
  const save = (unique: Record<string, unknown>) =>
    owner.request.put(`/api/artworks/${id}`, { data: { title: `Shoal ${fx.tag}`, unique } })
  await freeEditor()
  for (const [originalStatus, why] of [
    ['reserved', /Someone is buying this piece/],
    ['sold', /This piece is sold/],
  ] as const) {
    await set({ originalStatus })
    const refused = await save({ priceCents: PRICE + 100 })
    expect(refused.status(), originalStatus).toBe(409)
    expect(((await refused.json()) as { error: string }).error).toMatch(why)
    expect((await save({ priceCents: null })).status()).toBe(409)
    // The rest still saves, the same price with it.
    expect((await save({ priceCents: PRICE, buyNowShown: false })).status()).toBe(200)
    expect(await stored()).toMatchObject({ priceCents: PRICE, originalStatus, buyNowShown: false })
  }
  // The sale fell through: it changes again.
  for (const originalStatus of ['available', 'unavailable']) {
    await set({ originalStatus })
    expect((await save({ priceCents: PRICE + 100 })).status(), originalStatus).toBe(200)
    expect(await stored()).toMatchObject({ priceCents: PRICE + 100 })
  }
})

// ── What visitors get ─────────────────────────────────────────────────────

test('it has no price, and is Sold out only if people could buy it at once', () => {
  const piece = {
    priceCents: PRICE,
    buyNowShown: true,
    originalStatus: 'unavailable',
    shipsFromCountry: 'PT',
  }
  expect(publicPriceCents({ ...piece, originalStatus: 'available' }, PRICE)).toBe(PRICE)
  expect(publicPriceCents(piece, PRICE)).toBeNull()
  expect(publicStatusOf(piece, PRICE)).toBe('sold_out')
  for (const inquireOnly of [
    { priceCents: PRICE + 1 },
    { buyNowShown: false },
    { priceCents: null },
    { shipsFromCountry: 'MX' },
  ]) {
    expect(publicStatusOf({ ...piece, ...inquireOnly }, PRICE)).toBe('unavailable')
  }
  for (const status of ['available', 'reserved', 'sold']) {
    expect(publicStatusOf({ ...piece, originalStatus: status }, PRICE)).toBe(status)
  }
  // One nobody knows never counts as available.
  expect(publicPriceCents({ ...piece, originalStatus: 'other' }, PRICE)).toBeNull()
  expect(publicStatusOf({ ...piece, originalStatus: 'other' }, PRICE)).toBe('sold_out')

  const status = { enabled: true, review: 'approved', status: 'unavailable' } as const
  expect(uniqueStatusOf(status).label).toBe('Not available')
})

const open = async (page: Page, path: string) => {
  await seedCookieConsent(page)
  await page.goto(path)
}

test('its page: Sold out and no price, and its prints keep selling', async ({ page, request }) => {
  // On first: the same checks must be able to see it.
  await set({ printEnabled: true, printPriceCents: 10_000 })
  await open(page, `/artworks/${slug}/original`)
  const original = page.getByRole('region', { name: 'Original · unique work' })
  await expect(original.getByText('€457')).toBeVisible()
  await expect(original.getByRole('button', { name: 'Sold out' })).toHaveCount(0)
  await expect(page.getByText('How buying this original works')).toBeVisible()

  await set({ originalStatus: 'unavailable', printEnabled: true, printPriceCents: 10_000 })
  await page.reload()
  await expect(original.getByRole('button', { name: 'Sold out' })).toBeDisabled()
  await expect(original.getByRole('button')).toHaveCount(1)
  await expect(original.getByText('Available', { exact: true })).toHaveCount(0)
  await expect(page.getByText('How buying this original works')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Buy print', exact: true })).toBeVisible()

  for (const path of [
    `/artworks/${slug}`,
    `/artworks/${slug}/original`,
    `/api/artworks/by-slug/${slug}`,
    `/api/artworks/by-slug/${slug}/object`,
    '/originals',
  ]) {
    const body = await publicBody(request, path)
    for (const spelling of PRICE_SPELLINGS) expect(body, path).not.toContain(spelling)
    expect(body, path).not.toContain('The original is for sale')
  }
  const api = await (await request.get(`/api/artworks/by-slug/${slug}`)).json()
  expect(api.original).toMatchObject({ status: 'sold_out', priceCents: null })
})

test('a piece with only Inquire to buy keeps the button', async ({ page }) => {
  await set({ buyNowShown: false, originalStatus: 'unavailable' })
  await open(page, `/artworks/${slug}`)
  const original = page.getByRole('region', { name: 'Original · unique work' })
  await expect(original.getByText('Not available', { exact: true })).toBeVisible()
  await expect(original.getByRole('button', { name: 'Sold out' })).toHaveCount(0)
  await original.getByRole('button', { name: 'Inquire to buy' }).click()
  await expect(page.getByRole('dialog', { name: 'Inquire to buy this work' })).toBeVisible()

  await page.goto('/originals')
  const card = page.getByRole('article').filter({ hasText: `Shoal ${fx.tag}` })
  await expect(card.getByText('Not available', { exact: true })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Inquire', exact: true })).toBeVisible()
})

test('on Originals: after the available ones, Sold out, and still a way to its page', async ({
  page,
}) => {
  await set({ originalStatus: 'unavailable' })
  await set({}, fx.outsideArtworkId)
  await prisma.artwork.update({
    where: { id: fx.outsideArtworkId },
    data: {
      title: `Reef ${fx.tag}`,
      imageUrl: `https://example.invalid/${fx.tag}-reef.webp`,
      user: {
        update: { published: true, pickupAddress: { city: 'E2E Faro', country: 'PT' } },
      },
    },
    select: { id: true },
  })
  await open(page, '/originals')
  const card = page.getByRole('article').filter({ hasText: `Shoal ${fx.tag}` })
  const reef = page.getByRole('article').filter({ hasText: `Reef ${fx.tag}` })
  await expect(card.getByRole('link', { name: 'Sold out' })).toBeVisible()
  await expect(reef.getByRole('link', { name: 'Sold out' })).toHaveCount(0)
  const order = (await page.getByRole('article').allInnerTexts()).join('\n')
  expect(order.indexOf(`Reef ${fx.tag}`)).toBeGreaterThanOrEqual(0)
  expect(order.indexOf(`Reef ${fx.tag}`)).toBeLessThan(order.indexOf(`Shoal ${fx.tag}`))

  await page.getByRole('checkbox', { name: 'Available only' }).check()
  await expect(card).toHaveCount(0)
  await expect(reef).toBeVisible()
  await page.getByRole('checkbox', { name: 'Available only' }).uncheck()
  await card.getByRole('link', { name: 'Sold out' }).click()
  await page.waitForURL(`**/artworks/${slug}`)
})

// ── The switch in the editor ──────────────────────────────────────────────

const openEditor = async (context: BrowserContext) => {
  // Whoever had it open before keeps it a while (docs/gallerists G3): not what is tested here.
  await freeEditor()
  const page = await context.newPage()
  await seedCookieConsent(page)
  await page.goto(`/dashboard/artworks/${id}/edit`)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await expect(section).toBeVisible()
  await page.waitForLoadState('networkidle')
  const toggle = page.getByRole('switch', { name: 'Available for sale' })
  // The switch is drawn by its label; the input under it isn't visible.
  const flip = () => section.locator('label', { has: toggle }).click()
  return { page, section, toggle, flip }
}

test('the artist switches it off on the artwork’s page: at once, and a Save keeps it', async () => {
  await set()
  const { page, section, toggle, flip } = await openEditor(artist)
  await expect(toggle).toBeChecked()
  await flip()
  await expect(toggle).not.toBeChecked()
  await expect(section.getByText('Not available', { exact: true })).toBeVisible()
  await expect.poll(async () => (await stored()).originalStatus).toBe('unavailable')

  await page.getByLabel('Title', { exact: true }).fill(`Shoal again ${fx.tag}`)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL('**/dashboard/artworks')
  expect(await stored()).toMatchObject({ originalStatus: 'unavailable', priceCents: PRICE })
  await page.close()

  const again = await openEditor(artist)
  await expect(again.toggle).not.toBeChecked()
  await again.flip()
  await expect(again.toggle).toBeChecked()
  await expect.poll(async () => (await stored()).originalStatus).toBe('available')
  await again.page.close()
})

test('a switch that could not be saved goes back, and says so', async () => {
  await set()
  const { page, section, toggle, flip } = await openEditor(artist)
  // Sold in the meantime.
  await set({ originalStatus: 'sold' })
  await flip()
  await expect(section.getByRole('alert')).toContainText('The Art Room')
  await expect(toggle).toBeChecked()
  expect(await stored()).toMatchObject({ originalStatus: 'sold' })
  await page.close()
})

test('there is no switch before it is approved, nor once it is reserved or sold', async () => {
  for (const data of [
    { uniqueReview: 'draft' },
    { uniqueReview: 'submitted' },
    { originalStatus: 'reserved' },
    { originalStatus: 'sold' },
  ]) {
    await set(data)
    const { page, toggle } = await openEditor(artist)
    await expect(toggle, JSON.stringify(data)).toHaveCount(0)
    await page.close()
  }
})

test('while someone is buying it the price is locked, with a warning, for everyone', async () => {
  await set({ originalStatus: 'reserved' })
  for (const context of [artist, owner]) {
    const { page, section } = await openEditor(context)
    await expect(section.getByLabel('Artwork price')).toBeDisabled()
    await expect(section.getByText(/Someone is buying this piece/)).toBeVisible()
    await page.close()
  }
  await set()
  const { page, section } = await openEditor(owner)
  await expect(section.getByLabel('Artwork price')).toBeEnabled()
  await expect(section.getByText(/Someone is buying this piece/)).toHaveCount(0)
  // The Art Room has its own menu, with the artist's choice in it.
  await expect(section.getByLabel('The original is')).toContainText('Not available')
  await page.close()
})
