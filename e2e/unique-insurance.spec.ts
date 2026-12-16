import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'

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
 * What the insurer asks of an original (docs/unique-sales UQ8): from a country it doesn't cover, a
 * piece is Inquire to buy only and the section says why, without telling a gallerist the country;
 * and its condition is written down, its marks photographed, before it can be sent. Changes no
 * setting of the site: the price here is far under any Buy original cap.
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

const ADDRESS = {
  contactName: 'E2E Ana',
  line1: 'E2E Calle Secreta 80214',
  city: 'E2E Puebla Norte',
  postalCode: '72000',
  country: 'MX',
  phone: '+351 912 345 678',
  email: 'e2e-ship-from-80214@example.com',
  days: ['mon'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
}
const from = (country: string, city = ADDRESS.city) => ({ ...ADDRESS, country, city })

const CARE = [
  'ready_to_hang',
  'hang_wire',
  'assembly_none',
  'indoor_only',
  'fragile_none',
  'matte',
  'unframed',
  'edges_painted',
  'signed_back',
  'care:Dust with a dry soft brush only.',
]

let fx: GalleristFixture
let id: string
let slug: string
let title: string
let artist: BrowserContext
let gallerist: BrowserContext
let owner: BrowserContext

const set = (data: Record<string, unknown> = {}) =>
  prisma.artwork.update({
    where: { id },
    data: {
      uniqueEnabled: true,
      uniqueReview: 'approved',
      uniqueSubmittedAt: new Date(),
      uniqueApprovedAt: new Date(),
      priceCents: PRICE,
      buyNowShown: true,
      originalStatus: 'available',
      packingType: 'unframed_canvas',
      displayCare: [...CARE, 'condition_clean'],
      conditionNote: 'E2E as new 80214',
      ...data,
    },
    select: { id: true },
  })
const shipsFrom = async (pickup: unknown, own?: unknown) => {
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { pickupAddress: pickup as object, pickupAddressUpdatedAt: new Date() },
    select: { id: true },
  })
  if (own) await set({ shipFromAddress: own })
}

const open = async (page: Page, path: string) => {
  await seedCookieConsent(page)
  await page.goto(path)
}
const openEditor = async (context: BrowserContext) => {
  // Whoever had it open before keeps it a while (docs/gallerists G3): not what is tested here.
  await prisma.editLock.deleteMany({ where: { recordId: id } })
  const page = await context.newPage()
  await open(page, `/dashboard/artworks/${id}/edit`)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await expect(section).toBeVisible()
  await page.waitForLoadState('networkidle')
  return { page, section }
}

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  title = `Cove ${fx.tag}`
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: { password: await bcrypt.hash(password, 10), published: true },
    select: { email: true },
  })
  slug = (
    await prisma.artwork.update({
      where: { id },
      data: { title, imageUrl: `https://example.invalid/${id}.webp` },
      select: { slug: true },
    })
  ).slug
  await prisma.artworkMedia.createMany({
    data: ['front', 'back', 'detail', 'room'].map((role, order) => ({
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-${role}.jpg`,
      role,
      order,
    })),
  })
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
  gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
  // The session globalSetup saved.
  owner = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
})

test.beforeEach(async () => {
  // One artwork for all: each test starts from the artist's own address.
  await prisma.$executeRaw`UPDATE "Artwork" SET "shipFromAddress" = NULL WHERE id = ${id}`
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

// ── What visitors get ─────────────────────────────────────────────────────

test('from a country the insurer doesn’t cover it is Inquire to buy only, everywhere', async ({
  page,
  request,
}) => {
  await set()
  const reads = [`/artworks/${slug}`, `/api/artworks/by-slug/${slug}`, '/originals']
  const shown = async () => {
    const bodies = await Promise.all(reads.map((path) => publicBody(request, path)))
    return bodies.map((body) => PRICE_SPELLINGS.some((spelling) => body.includes(spelling)))
  }

  // Covered first: the same reads must be able to show it.
  await shipsFrom(from('PT'))
  expect(await shown()).toEqual([true, true, true])
  // Covered for shipments abroad only: the price stays, the buyer's country is checkout's to ask.
  await shipsFrom(from('CH'))
  expect(await shown()).toEqual([true, true, true])

  await shipsFrom(from('MX'))
  expect(await shown()).toEqual([false, false, false])
  // The address it really ships from counts, its own before the artist's.
  await shipsFrom(from('PT'), from('MX'))
  expect(await shown()).toEqual([false, false, false])
  await shipsFrom(from('MX'), from('PT'))
  expect(await shown()).toEqual([true, true, true])

  await shipsFrom(from('PT'), from('MX'))
  await open(page, `/artworks/${slug}`)
  const original = page.getByRole('region', { name: 'Original · unique work' })
  await expect(original.getByText('Available', { exact: true })).toBeVisible()
  await expect(original.getByRole('button', { name: 'Inquire to buy' })).toBeVisible()
  await expect(original.getByText(/we’ll tell you the price/)).toBeVisible()

  // Switched off by its artist, it was never one to buy at once: not "Sold out".
  await set({ originalStatus: 'unavailable' })
  const api = await (await request.get(`/api/artworks/by-slug/${slug}`)).json()
  expect(api.original).toMatchObject({ status: 'unavailable', priceCents: null })
})

test('the list of originals never carries where a piece ships from', async ({ request }) => {
  await set()
  await shipsFrom(from('PT'))
  const body = await (await request.get('/originals')).text()
  expect(body).toContain(title)
  for (const secret of [ADDRESS.city, ADDRESS.line1, 'shipsFromCountry', 'pickupAddress']) {
    expect(body, secret).not.toContain(secret)
  }
})

// ── What the section says ─────────────────────────────────────────────────

test('the artist reads why: the country, and that buyers inquire', async () => {
  await set({ uniqueReview: 'draft' })
  await shipsFrom(from('MX'))
  const { page, section } = await openEditor(artist)
  await expect(section.getByText('Sold by inquiry only.')).toBeVisible()
  await expect(section.getByText(/Our insurer doesn’t cover shipments from Mexico/)).toBeVisible()
  // And the price box no longer promises a purchase at once.
  await expect(section.getByText(/buyers see the price and can buy the piece at once/)).toHaveCount(
    0,
  )
  await expect(section.getByText(/because of where it ships from/)).toBeVisible()
  await page.close()

  await shipsFrom(from('CH'))
  const swiss = await openEditor(artist)
  await expect(swiss.section.getByText('Sold by inquiry only.')).toHaveCount(0)
  await expect(
    swiss.section.getByText(/covers shipments from Switzerland to other countries only/),
  ).toBeVisible()
  await expect(
    swiss.section.getByText(/buyers see the price and can buy the piece at once/),
  ).toBeVisible()

  // A covered address for this piece only: it follows what is chosen, before any Save.
  await swiss.section
    .getByRole('radio', { name: 'A different address for this piece' })
    .check({ force: true })
  await expect(swiss.section.getByText(/to other countries only/)).toHaveCount(0)
  await swiss.page.close()
})

test('a gallerist reads that buyers inquire, never the country', async () => {
  await set({ uniqueReview: 'draft' })
  await shipsFrom(from('MX'))
  const read = async (context: BrowserContext) => {
    const text = await (await context.request.get(`/api/artworks/${id}`)).text()
    return { text, piece: JSON.parse(text).uniquePiece as { uninsured: boolean } }
  }
  const hers = await read(gallerist)
  expect(hers.piece.uninsured).toBe(true)
  for (const secret of ['"MX"', 'Mexico', ADDRESS.city, ADDRESS.line1]) {
    expect(hers.text, secret).not.toContain(secret)
  }
  const { page, section } = await openEditor(gallerist)
  await expect(section.getByText('Sold by inquiry only.')).toBeVisible()
  await expect(section.getByText(/from where this piece is/)).toBeVisible()
  expect(await page.content()).not.toContain('Mexico')
  await page.close()

  // Covered abroad only names one of a few countries: hers says nothing of it.
  await shipsFrom(from('CH'))
  const swiss = await read(gallerist)
  expect(swiss.piece.uninsured).toBe(false)
  expect(swiss.text).not.toContain('"CH"')
  // Nobody is told anything before there is an address.
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { pickupAddress: undefined, pickupAddressUpdatedAt: null },
    select: { id: true },
  })
  await prisma.$executeRaw`UPDATE "User" SET "pickupAddress" = NULL WHERE id = ${fx.managedId}`
  expect((await read(gallerist)).piece.uninsured).toBe(false)
})

test('The Art Room reads it on the review page, before approving', async () => {
  await set({ uniqueReview: 'submitted' })
  await shipsFrom(from('MX'))
  const page = await owner.newPage()
  await open(page, `/admin/unique-pieces/${id}`)
  await expect(
    page.getByText(
      'Inquire to buy, with no price shown: our insurer doesn’t cover shipments from where it is.',
    ),
  ).toBeVisible()

  await shipsFrom(from('CH'))
  await page.reload()
  await expect(page.getByText(/Buy original, with its price shown/)).toBeVisible()
  await expect(page.getByText(/Covered for shipments abroad only/)).toBeVisible()
  await page.close()
})

// ── Its condition ─────────────────────────────────────────────────────────

test('the condition asks for a note either way, and a photo of the marks', async () => {
  await set({ uniqueReview: 'draft', displayCare: CARE, conditionNote: null })
  await shipsFrom(from('PT'))
  const { page, section } = await openEditor(artist)
  const marksPhoto = section.getByRole('button', { name: /^Marks or flaws .*Required/ })
  await expect(marksPhoto).toHaveCount(0)

  await section.getByRole('button', { name: 'No marks or flaws' }).click()
  await section.getByLabel(/^Describe its condition/).fill('E2E as new, never framed')
  await expect(marksPhoto).toHaveCount(0)

  await section.getByRole('button', { name: 'There are marks or flaws' }).click()
  await expect(marksPhoto).toBeVisible()
  await expect(section.getByText('Photos missing: marks or flaws')).toBeVisible()
  const note = section.getByLabel(/^Which marks, and where\?/)
  await note.fill('')
  await expect(section.getByText('Condition: describe it in a note')).toBeVisible()
  await note.fill('E2E a small scratch, top left')
  await expect(section.getByText('Condition: describe it in a note')).toHaveCount(0)

  await section.getByRole('button', { name: 'No marks or flaws' }).click()
  await section.getByLabel(/^Describe its condition/).fill('E2E as new, never framed')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL('**/dashboard/artworks')
  const stored = await prisma.artwork.findUniqueOrThrow({
    where: { id },
    select: { conditionNote: true, displayCare: true },
  })
  // Kept for a piece with no marks too.
  expect(stored.conditionNote).toBe('E2E as new, never framed')
  expect(stored.displayCare).toContain('condition_clean')
  await page.close()
})

test('it can’t be sent without the note, nor with marks nobody photographed', async () => {
  await shipsFrom(from('PT'))
  const sent = async (data: Record<string, unknown>) => {
    await set({ uniqueReview: 'draft', ...data })
    const response = await artist.request.post(`/api/artworks/${id}/submit-original`)
    return ((await response.json()) as { missing?: string[] }).missing ?? []
  }
  expect(await sent({ conditionNote: null })).toContain('condition')
  expect(await sent({})).not.toContain('condition')
  const marks = { displayCare: [...CARE, 'condition_marks'], conditionNote: 'E2E a scratch' }
  expect(await sent({})).not.toContain('photos')
  expect(await sent(marks)).toContain('photos')
  await prisma.artworkMedia.create({
    data: {
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-marks.jpg`,
      role: 'marks',
      order: 9,
    },
  })
  expect(await sent(marks)).not.toContain('photos')
})

test('buyers read the note, with marks or without', async ({ page }) => {
  await shipsFrom(from('PT'))
  await set()
  await open(page, `/artworks/${slug}`)
  const facts = page.getByRole('region', { name: 'Condition and details' })
  await expect(facts.getByText('No marks or flaws')).toBeVisible()
  await expect(facts.getByText('Condition note', { exact: true })).toBeVisible()
  await expect(facts.getByText('E2E as new 80214')).toBeVisible()
})
