import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import {
  adminApi,
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin, signInWithCredentials } from './plain-admin-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * The artwork editor's "Sell as unique piece" section (docs/unique-sales UQ4), one test per rule of
 * who sees and who changes what. A throwaway artist with a throwaway gallerist; the general
 * commission on originals is set for the run and put back after.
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

const PRICE = 145_000
const GENERAL = 25
const OVERRIDE = 35
const NOTE = 'E2E-why-this-rate-40718'
const CUT = 37.7
const STREET = 'E2E Rua Secreta 40718'

const ADDRESS = {
  contactName: 'E2E Ana',
  line1: STREET,
  city: 'Porto',
  postalCode: '4000-123',
  country: 'PT',
  phone: '+351 912 345 678',
  email: 'e2e-ship-from-40718@example.com',
  days: ['mon'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
}
/** Everything the checklist asks, but the terms, the pickup address and the photos. */
const PIECE = {
  enabled: true,
  priceCents: PRICE,
  packingType: 'unframed_canvas',
  displayCare: [
    'ready_to_hang',
    'hang_wire',
    'assembly_none',
    'indoor_only',
    'fragile_none',
    'matte',
    'unframed',
    'edges_painted',
    'signed_back',
    'condition_clean',
    'care:Dust with a dry soft brush only.',
  ],
  conditionNote: 'As new, never framed.',
}
const SIZES = { heightCm: 80, widthCm: 60, depthCm: 3.5, weightKg: 2.4 }

let fx: GalleristFixture
let baseURL: string
let id: string
let artist: BrowserContext
let gallerist: BrowserContext
let owner: Awaited<ReturnType<typeof adminApi>>
let settingsBefore: { originalsCommissionPct: number | null } | null

const stored = () =>
  prisma.artwork.findUniqueOrThrow({
    where: { id },
    select: {
      uniqueEnabled: true,
      uniqueReview: true,
      uniqueSubmittedAt: true,
      printEnabled: true,
      priceCents: true,
      commissionPctOverride: true,
      commissionOverrideNote: true,
      shipFromAddress: true,
      originalStatus: true,
      buyNowShown: true,
      packingType: true,
      displayCare: true,
      heightCm: true,
      weightKg: true,
      dimensions: true,
    },
  })

const put = (api: APIRequestContext, data: Record<string, unknown>) =>
  api.put(`/api/artworks/${id}`, { data: { title: 'E2E Unique', ...data } })
const save = (api: APIRequestContext, unique: Record<string, unknown>) => put(api, { unique })

type View = {
  enabled: boolean
  priceCents: number | null
  commissionPct: number | null
  commissionSource: string
  override?: { pct: number | null; note: string | null }
  shipFromAddress?: unknown
  shipsFromOther: boolean
  termsAccepted: boolean
}
const read = async (api: APIRequestContext) => {
  const response = await api.get(`/api/artworks/${id}`)
  expect(response.ok()).toBe(true)
  const text = await response.text()
  return { text, piece: (JSON.parse(text) as { uniquePiece: View }).uniquePiece }
}
const addPhotos = (roles: string[]) =>
  prisma.artworkMedia.createMany({
    data: roles.map((role, order) => ({
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-${role}.jpg`,
      role,
      order,
    })),
  })
const setOnSale = () =>
  prisma.artwork.update({
    where: { id },
    data: { uniqueEnabled: true, uniqueReview: 'approved', priceCents: PRICE },
    select: { id: true },
  })
const setDraft = () =>
  prisma.artwork.update({
    where: { id },
    data: { uniqueEnabled: true, uniqueReview: 'draft', priceCents: PRICE },
    select: { id: true },
  })

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  settingsBefore = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsCommissionPct: true },
  })
  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: { originalsCommissionPct: GENERAL },
    create: { id: 1, originalsCommissionPct: GENERAL },
    select: { id: true },
  })
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      password: await bcrypt.hash(password, 10),
      published: true,
      galleristOriginalsCutPct: CUT,
    },
    select: { email: true },
  })
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
  gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
  owner = await adminApi(browser, baseURL)
})

test.afterAll(async () => {
  if (settingsBefore) {
    await prisma.siteSettings.update({ where: { id: 1 }, data: settingsBefore })
  }
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await artist?.close()
  await gallerist?.close()
  await teardownGalleristFixture(fx)
})

test('the switch is independent of print sales', async () => {
  expect(
    (await put(artist.request, { printEnabled: true, unique: PIECE, ...SIZES })).status(),
  ).toBe(200)
  expect(await stored()).toMatchObject({
    uniqueEnabled: true,
    printEnabled: true,
    priceCents: PRICE,
    packingType: 'unframed_canvas',
    heightCm: 80,
    weightKg: 2.4,
    uniqueReview: 'draft',
  })
  // An image's printed size line is its own: the piece's size never rewrites it.
  expect((await stored()).dimensions).toBeNull()

  await put(artist.request, { printEnabled: false, unique: PIECE })
  expect(await stored()).toMatchObject({ uniqueEnabled: true, printEnabled: false })
  await put(artist.request, { printEnabled: true, unique: { enabled: false } })
  expect(await stored()).toMatchObject({ uniqueEnabled: false, printEnabled: true })
  // Off keeps what was filled in.
  expect((await stored()).priceCents).toBe(PRICE)

  // A save that knows nothing of the section (the 3D editor's window) leaves it alone.
  await save(artist.request, PIECE)
  await put(artist.request, { printEnabled: true })
  expect(await stored()).toMatchObject({ uniqueEnabled: true, priceCents: PRICE })
})

test('only an image or an object can be sold as a unique piece', async () => {
  await prisma.artwork.update({ where: { id }, data: { artworkType: 'sound' } })
  try {
    const refused = await put(artist.request, { artworkType: 'sound', unique: PIECE })
    expect(refused.status()).toBe(400)
  } finally {
    await prisma.artwork.update({ where: { id }, data: { artworkType: 'image' } })
  }
})

test('the artist, their gallerist and the super admin see the price and the rate that applies', async () => {
  for (const api of [artist.request, gallerist.request, owner.request]) {
    expect((await read(api)).piece).toMatchObject({
      priceCents: PRICE,
      commissionPct: GENERAL,
      commissionSource: 'general',
    })
  }
})

test('the commission override is the super admin’s alone: not returned, not accepted', async ({
  browser,
}) => {
  const set = await save(owner.request, {
    ...PIECE,
    commissionPctOverride: OVERRIDE,
    commissionOverrideNote: NOTE,
  })
  expect(set.status(), await set.text()).toBe(200)
  expect((await read(owner.request)).piece.override).toEqual({ pct: OVERRIDE, note: NOTE })

  const plain = await signInAsPlainAdmin(browser, baseURL)
  // Without it, any save of theirs is refused before these rules are asked.
  expect((await viewAs(plain.request, fx.managedId)).ok()).toBe(true)
  try {
    for (const [who, api] of [
      ['the artist', artist.request],
      ['the gallerist', gallerist.request],
      ['another admin', plain.request],
    ] as const) {
      const { text, piece } = await read(api)
      // The rate that applies, yes; the control and the note, no.
      expect(piece, who).toMatchObject({ commissionPct: OVERRIDE, commissionSource: 'piece' })
      expect(piece.override, who).toBeUndefined()
      expect(text, who).not.toContain(NOTE)
      expect(text, who).not.toContain('verride')

      for (const attempt of [
        { commissionPctOverride: 1 },
        { commissionPctOverride: null },
        { commissionOverrideNote: 'mine' },
      ]) {
        expect((await save(api, { ...PIECE, ...attempt })).status(), who).toBe(403)
      }
      // Nor around the section.
      await put(api, { commissionPctOverride: 1, commissionOverrideNote: 'mine' })
      expect(await stored(), who).toMatchObject({
        commissionPctOverride: OVERRIDE,
        commissionOverrideNote: NOTE,
      })
    }
  } finally {
    await plain.close()
  }

  // The owner viewing as the gallerist sees what she sees.
  await viewAs(owner.request, fx.galleristId)
  await viewAs(owner.request, fx.managedId)
  try {
    expect((await read(owner.request)).piece.override).toBeUndefined()
    expect((await save(owner.request, { commissionPctOverride: 1 })).status()).toBe(403)
  } finally {
    await stopViewingAs(owner.request)
    await stopViewingAs(owner.request)
  }

  for (const bad of [-1, 101, 12.345, '20']) {
    expect((await save(owner.request, { ...PIECE, commissionPctOverride: bad })).status()).toBe(400)
  }

  // Empty means the general rate applies.
  await save(owner.request, { ...PIECE, commissionPctOverride: null })
  expect((await read(artist.request)).piece).toMatchObject({
    commissionPct: GENERAL,
    commissionSource: 'general',
  })
})

test('the gallerist’s cut is never in what the artist receives', async () => {
  for (const path of [
    `/api/artworks/${id}`,
    `/api/artworks?userId=${fx.managedId}`,
    `/dashboard/artworks/${id}/edit`,
  ]) {
    const body = await (await artist.request.get(path)).text()
    expect(body, path).not.toContain(String(CUT))
    expect(body, path).not.toMatch(/OriginalsCut|galleristCut/)
  }
})

test('a different address to ship from: the artist and the super admin only', async ({
  browser,
}) => {
  const bad = await save(artist.request, { ...PIECE, shipFromAddress: { ...ADDRESS, city: '' } })
  expect(bad.status()).toBe(400)
  const ok = await save(artist.request, { ...PIECE, shipFromAddress: ADDRESS })
  expect(ok.status(), await ok.text()).toBe(200)
  expect(await ok.text()).not.toContain(STREET)
  expect((await read(artist.request)).piece.shipFromAddress).toEqual(ADDRESS)
  expect((await read(owner.request)).piece.shipFromAddress).toEqual(ADDRESS)

  const plain = await signInAsPlainAdmin(browser, baseURL)
  const visitor = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  })
  const never = async (api: APIRequestContext, who: string) => {
    const { text, piece } = await read(api)
    expect(piece.shipsFromOther, who).toBe(true)
    expect(text, who).not.toContain(STREET)
    expect(text, who).not.toContain(ADDRESS.email)
    expect(text, who).not.toContain('pickupPlace')
    expect((await save(api, { ...PIECE, shipFromAddress: null })).status(), who).toBe(403)
    expect((await save(api, { ...PIECE, shipFromAddress: ADDRESS })).status(), who).toBe(403)
  }
  try {
    await never(gallerist.request, 'the gallerist viewing as the artist')
    // On their own account, no more than when viewing as the artist.
    expect((await stopViewingAs(gallerist.request)).ok()).toBe(true)
    const own = await gallerist.request.get(`/api/artworks/${id}`)
    expect(await own.text(), 'the gallerist as herself').not.toContain(STREET)
    const write = await save(gallerist.request, { ...PIECE, shipFromAddress: null })
    expect(write.status(), 'the gallerist as herself').toBe(403)
    expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
    await never(plain.request, 'another admin')
    expect((await viewAs(plain.request, fx.managedId)).ok()).toBe(true)
    await never(plain.request, 'another admin viewing as the artist')
    const { slug } = await prisma.artwork.findUniqueOrThrow({
      where: { id },
      select: { slug: true },
    })
    for (const path of [`/api/artworks/${id}`, `/artworks/${slug}`]) {
      const response = await visitor.request.get(path)
      expect(response.ok(), path).toBe(true)
      expect(await response.text(), path).not.toContain(STREET)
    }
  } finally {
    await visitor.close()
    await plain.close()
  }
  expect((await stored()).shipFromAddress).toEqual(ADDRESS)

  // The log says what changed, never the address.
  const log = await prisma.auditEvent.findMany({ where: { recordId: id } })
  expect(JSON.stringify(log)).not.toContain(STREET)
  expect(JSON.stringify(log)).not.toContain(NOTE)
})

test('a draft is not public: nothing of the section reaches a visitor', async ({ browser }) => {
  const visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  try {
    for (const path of [`/api/artworks/${id}`, `/api/artworks?userId=${fx.managedId}`]) {
      const body = await (await visitor.request.get(path)).text()
      for (const field of [
        'uniquePiece',
        'uniqueEnabled',
        'uniqueReview',
        'displayCare',
        'packingType',
        'conditionNote',
        'buyNowShown',
      ]) {
        expect(body, `${path}: ${field}`).not.toContain(field)
      }
    }
  } finally {
    await visitor.close()
  }
})

test('the terms are accepted by the artist, from their own account', async () => {
  const refused = await gallerist.request.post('/api/unique-terms', {
    data: { artistId: fx.managedId },
  })
  expect(refused.status()).toBe(403)
  expect((await read(artist.request)).piece.termsAccepted).toBe(false)
  // Nor for someone else.
  const other = await artist.request.post('/api/unique-terms', { data: { artistId: fx.outsideId } })
  expect(other.status()).toBe(403)

  const accepted = await artist.request.post('/api/unique-terms', {
    data: { artistId: fx.managedId },
  })
  expect(accepted.status(), await accepted.text()).toBe(200)
  expect((await read(artist.request)).piece.termsAccepted).toBe(true)
  // Once per artist.
  await artist.request.post('/api/unique-terms', { data: { artistId: fx.managedId } })
  expect(
    await prisma.auditEvent.count({
      where: { recordId: fx.managedId, action: 'artist.unique-terms' },
    }),
  ).toBe(1)
})

test('the super admin can accept the terms for the artist, and the log says who did', async () => {
  const where = { recordId: fx.managedId, action: 'artist.unique-terms' }
  const accept = (api: APIRequestContext) =>
    api.post('/api/unique-terms', { data: { artistId: fx.managedId } })
  await prisma.auditEvent.deleteMany({ where })
  // Viewing as the gallerist, the owner has only what she has.
  expect((await viewAs(owner.request, fx.galleristId)).ok()).toBe(true)
  expect((await accept(owner.request)).status()).toBe(403)
  await stopViewingAs(owner.request)

  await setDraft()
  const context = await adminContext()
  try {
    const page = await openEditor(context)
    const section = page.getByRole('region', { name: 'Sell as unique piece' })
    await section.getByRole('button', { name: 'I accept these terms' }).click()
    await expect(section.getByText('Accepted, for all the artist’s originals')).toBeVisible()
    await page.close()
  } finally {
    await context.close()
  }
  const [event, ...more] = await prisma.auditEvent.findMany({
    where,
    select: { actorId: true, actorRole: true, recordLabel: true },
  })
  expect(more).toEqual([])
  expect(event.actorId).not.toBe(fx.managedId)
  expect(event.actorRole).toBe('admin')
  // Whose terms they are, by the artist's own name.
  expect(event.recordLabel).toContain('E2E Managed')
  expect((await read(artist.request)).piece.termsAccepted).toBe(true)
  // The owner's page held the artwork: the artist saves next.
  await prisma.editLock.deleteMany({ where: { recordId: id } })
})

test('photos: the artist adds them to a unique piece of their own, not to any other image', async () => {
  const ask = (api: APIRequestContext) =>
    api.post('/api/artwork-media', {
      data: {
        type: 'request-upload',
        artworkId: id,
        contentType: 'image/jpeg',
        fileSize: 1000,
      },
    })
  expect((await ask(artist.request)).status()).toBe(200)
  expect((await ask(gallerist.request)).status()).toBe(200)
  await save(artist.request, { enabled: false })
  expect((await ask(artist.request)).status()).toBe(403)
  await save(artist.request, PIECE)
})

test('photos of the original stay private until it is on sale', async ({ browser }) => {
  const artwork = await prisma.artwork.findUniqueOrThrow({ where: { id }, select: { slug: true } })
  const visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const seen = async (role: string) =>
    (await (await visitor.request.get(`/api/artworks/by-slug/${artwork.slug}`)).text()).includes(
      `${id}-${role}.jpg`,
    )
  await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
  // One the gallery added before, with no label: on the page today, and it stays there.
  await prisma.artworkMedia.create({
    data: {
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-mockup.jpg`,
      order: 9,
    },
  })
  await addPhotos(['back'])
  try {
    await setDraft()
    expect(await seen('mockup')).toBe(true)
    expect(await seen('back')).toBe(false)
    expect(await (await visitor.request.get(`/artworks/${artwork.slug}`)).text()).not.toContain(
      `${id}-back.jpg`,
    )
    await setOnSale()
    expect(await seen('back')).toBe(true)
    await setDraft()

    // So the artist can't take a label off.
    const back = await prisma.artworkMedia.findFirstOrThrow({
      where: { artworkId: id, role: 'back' },
      select: { id: true },
    })
    const unlabel = await artist.request.patch('/api/artwork-media', {
      data: { id: back.id, role: null },
    })
    expect(unlabel.status()).toBe(400)
  } finally {
    await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
    await visitor.close()
  }
})

test('Send for approval: refused while a step is missing, then submitted', async () => {
  const send = (api: APIRequestContext) => api.post(`/api/artworks/${id}/submit-original`)
  const { technique: _none, ...sizes } = { technique: '', ...SIZES }
  await put(artist.request, { technique: 'Oil on linen', unique: PIECE, ...sizes })

  const early = await send(artist.request)
  expect(early.status()).toBe(400)
  expect(((await early.json()) as { missing: string[] }).missing).toEqual(['pickup', 'photos'])
  expect((await stored()).uniqueReview).toBe('draft')

  await prisma.user.update({
    where: { id: fx.managedId },
    data: { pickupAddress: ADDRESS, pickupAddressUpdatedAt: new Date() },
    select: { id: true },
  })
  await addPhotos(['front', 'back', 'detail', 'room'])

  // Nobody sets the review by saving.
  for (const api of [artist.request, gallerist.request, owner.request]) {
    await save(api, { ...PIECE, review: 'approved', uniqueReview: 'approved' })
    await put(api, { uniqueReview: 'approved' })
    expect((await stored()).uniqueReview).toBe('draft')
  }

  const sent = await send(artist.request)
  expect(sent.status(), await sent.text()).toBe(200)
  const after = await stored()
  expect(after.uniqueReview).toBe('submitted')
  expect(after.uniqueSubmittedAt).not.toBeNull()
  // Once: a second press changes nothing.
  expect((await send(artist.request)).status()).toBe(409)

  // Switched off, it is no longer waiting for approval.
  await save(artist.request, { enabled: false })
  expect(await stored()).toMatchObject({ uniqueEnabled: false, uniqueReview: 'draft' })
  expect((await send(artist.request)).status()).toBe(400)

  // Nor can anyone else's artist or a visitor send it.
  await save(artist.request, PIECE)
  const outsider = await owner.request.fetch(`${baseURL}/api/artworks/${id}/submit-original`, {
    method: 'POST',
    headers: { cookie: '' },
  })
  expect(outsider.status()).not.toBe(200)
  expect((await stored()).uniqueReview).toBe('draft')
})

test('once on sale, its price, its place on sale and its deletion are The Art Room’s', async () => {
  await setOnSale()
  try {
    for (const api of [artist.request, gallerist.request]) {
      const price = await save(api, { ...PIECE, priceCents: PRICE + 100 })
      expect(price.status()).toBe(409)
      expect(((await price.json()) as { error: string }).error).toMatch(/only The Art Room/)
      expect((await save(api, { enabled: false })).status()).toBe(409)
      // Everything else still saves, the unchanged price with it.
      expect((await save(api, PIECE)).status()).toBe(200)
    }
    expect((await artist.request.delete(`/api/artworks/${id}`)).status()).toBe(409)
    expect(await stored()).toMatchObject({ uniqueEnabled: true, priceCents: PRICE })

    const changed = await save(owner.request, { ...PIECE, priceCents: 150_000 })
    expect(changed.status(), await changed.text()).toBe(200)
    expect(await stored()).toMatchObject({ priceCents: 150_000, uniqueReview: 'approved' })
    const log = await prisma.auditEvent.findFirst({
      where: { recordId: id, action: 'artwork.price' },
      orderBy: { createdAt: 'desc' },
      select: { details: true },
    })
    expect(log?.details).toEqual({ variant: 'Original', price: '€1,450.00 → €1,500.00' })
  } finally {
    await setDraft()
  }
})

test('Available, Sold and Show Buy original are set by The Art Room', async () => {
  await setOnSale()
  try {
    for (const api of [artist.request, gallerist.request]) {
      expect((await save(api, { ...PIECE, originalStatus: 'sold' })).status()).toBe(403)
      expect((await save(api, { ...PIECE, buyNowShown: false })).status()).toBe(403)
    }
    expect((await save(owner.request, { ...PIECE, originalStatus: 'lost' })).status()).toBe(400)
    const sold = await save(owner.request, { ...PIECE, originalStatus: 'sold', buyNowShown: false })
    expect(sold.status(), await sold.text()).toBe(200)
    expect(await stored()).toMatchObject({ originalStatus: 'sold', buyNowShown: false })
  } finally {
    await prisma.artwork.update({
      where: { id },
      data: { originalStatus: 'available', buyNowShown: true },
      select: { id: true },
    })
    await setDraft()
  }
})

// ── The page ──────────────────────────────────────────────────────────────

const openEditor = async (context: BrowserContext): Promise<Page> => {
  // Whoever had it open before keeps it a while (docs/gallerists G3): not what is tested here.
  await prisma.editLock.deleteMany({ where: { recordId: id } })
  const page = await context.newPage()
  await seedCookieConsent(page)
  await page.goto(`/dashboard/artworks/${id}/edit`)
  await expect(page.getByRole('heading', { name: 'Sell as unique piece' })).toBeVisible()
  // The dev server mounts the page twice, so it reads the artwork twice: the second answer would
  // undo a change made before it.
  await page.waitForLoadState('networkidle')
  return page
}

test('the artist fills in the section on the editor’s own page, and sees the split', async () => {
  await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
  await prisma.artwork.update({
    where: { id },
    data: {
      uniqueEnabled: false,
      uniqueReview: 'draft',
      priceCents: null,
      displayCare: [],
      packingType: null,
      shipFromAddress: undefined,
    },
    select: { id: true },
  })
  const page = await openEditor(artist)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await expect(
    page.getByRole('navigation', { name: 'On this page' }).getByRole('link').first(),
  ).toHaveText('Sell as unique piece')
  // The switch itself is drawn by its label; the input under it isn't visible.
  await section.locator('label', { has: page.getByRole('switch') }).click()
  await expect(section.getByRole('switch')).toBeChecked()

  // Details no longer asks for what the section asks.
  await expect(page.getByText('Technique / medium')).toHaveCount(0)

  await section.getByLabel('Artwork price').fill('1,450')
  await expect(section.getByText('you earn €1,087.50')).toBeVisible()
  await expect(section.getByText('the general rate for originals')).toBeVisible()
  await expect(section.getByText('Super admin only')).toHaveCount(0)
  await expect(section.getByRole('button', { name: 'Send for approval' })).toBeDisabled()

  // Errors only on Save, gone once fixed.
  await section.getByLabel('Artwork price').fill('abc')
  await expect(section.getByText('Enter the price in euros')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(section.getByText('Enter the price in euros')).toBeVisible()
  await section.getByLabel('Artwork price').fill('1450')
  await expect(section.getByText('Enter the price in euros')).toHaveCount(0)

  await section.getByRole('button', { name: 'Unframed canvas' }).click()
  await expect(section.getByRole('group', { name: /edges/i })).toBeVisible()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.waitForURL('**/dashboard/artworks')
  expect(await stored()).toMatchObject({
    uniqueEnabled: true,
    priceCents: PRICE,
    packingType: 'unframed_canvas',
  })
  await page.close()
})

test('the super admin has the override; the gallerist has the split and no address', async () => {
  await prisma.artwork.update({
    where: { id },
    data: { priceCents: PRICE, shipFromAddress: ADDRESS },
    select: { id: true },
  })
  const context = await adminContext()
  try {
    const page = await openEditor(context)
    const section = page.getByRole('region', { name: 'Sell as unique piece' })
    await expect(section.getByText('Super admin only')).toBeVisible()
    await section.getByRole('radio', { name: 'Use a rate for this piece only' }).check()
    await section.getByLabel('Rate for this piece', { exact: true }).fill('35')
    await expect(section.getByText('artist earns €942.50').first()).toBeVisible()
    await page.close()
  } finally {
    await context.close()
  }

  const page = await openEditor(gallerist)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await expect(section.getByText('€1,087.50').first()).toBeVisible()
  await expect(section.getByText('Super admin only')).toHaveCount(0)
  await expect(
    section.getByText('Only the artist and the super admin can see this address'),
  ).toBeVisible()
  expect(await page.content()).not.toContain(STREET)
  await page.close()
})

test('from the page: accept the terms, save to add photos, then send for approval', async () => {
  await prisma.auditEvent.deleteMany({
    where: { recordId: fx.managedId, action: 'artist.unique-terms' },
  })
  await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { pickupAddress: ADDRESS },
    select: { id: true },
  })
  await setDraft()
  expect(
    (await put(artist.request, { technique: '<p>Oil</p>', unique: PIECE, ...SIZES })).ok(),
  ).toBe(true)
  await prisma.artwork.update({ where: { id }, data: { uniqueEnabled: false } })

  const page = await openEditor(artist)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await section.locator('label', { has: page.getByRole('switch') }).click()
  // What was filled in before is still there.
  await expect(section.getByLabel('Artwork price')).toHaveValue('1450')
  await section.getByRole('button', { name: 'I accept these terms' }).click()
  await expect(section.getByText('Accepted, for all your originals')).toBeVisible()
  await section.getByRole('button', { name: 'Save and add photos' }).click()
  await expect(section.getByRole('button', { name: /^Back .*Required/ })).toBeVisible()
  await expect(section.getByText('1 step left before you can send it for approval')).toBeVisible()
  await page.close()

  await addPhotos(['front', 'back', 'detail', 'room'])
  const ready = await openEditor(artist)
  await ready.getByRole('button', { name: 'Send for approval' }).click()
  const dialog = ready.getByRole('dialog')
  await expect(dialog).toContainText('Buyers pay €1,450 · You earn €1,087.50')
  await dialog.getByRole('button', { name: 'Send for approval' }).click()
  await expect(ready.getByText('Waiting for approval', { exact: true })).toBeVisible()
  expect((await stored()).uniqueReview).toBe('submitted')
  await ready.close()
})

test('once on sale, the page locks its price and its switch for the artist and the gallerist', async () => {
  await setOnSale()
  for (const context of [artist, gallerist]) {
    const page = await openEditor(context)
    const section = page.getByRole('region', { name: 'Sell as unique piece' })
    await expect(section.getByRole('switch', { name: 'Sell as unique piece' })).toBeDisabled()
    await expect(section.getByLabel('Artwork price')).toBeDisabled()
    await expect(section.getByRole('button', { name: 'Ask to change it' })).toHaveCount(
      context === artist ? 1 : 0,
    )
    await page.close()
  }
  const context = await adminContext()
  try {
    const page = await openEditor(context)
    const section = page.getByRole('region', { name: 'Sell as unique piece' })
    await expect(section.getByLabel('Artwork price')).toBeEnabled()
    await expect(section.getByLabel('The original is')).toHaveValue('available')
  } finally {
    await context.close()
  }
})

/** A browser as the super admin, from the session globalSetup saved. */
let adminContext: () => Promise<BrowserContext>
test.beforeAll(({ browser }) => {
  adminContext = () => browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
})
