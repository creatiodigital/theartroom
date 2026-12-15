import {
  test,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'
import { PICKUP_COUNTRIES, parsePickupAddress } from '@/lib/uniqueSales/parsePickupAddress'
import type { PickupAddress } from '@/lib/uniqueSales/pickupAddress'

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
 * Artist profile › Pickup address for originals (docs/unique-sales UQ3). Where the courier collects
 * a sold original: for the artist and the super admin, and later the courier. Never a gallerist,
 * never another admin, never the public.
 *
 * The artist is a throwaway one, managed by a throwaway gallerist. They fill in the form as anyone
 * would; every later test then looks for what they typed in what everybody else receives.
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

const PAGE = '/dashboard/profile/pickup-address'
const REFUSED = 'Only the artist and the super admin can see this address.'

let fx: GalleristFixture
let artist: { email: string; password: string; handler: string }
let artworkSlug: string
let baseURL: string
/** The page's save (a server action), as the artist's browser sends it: replayed below. */
let saveAction: string
/** What the artist typed, recognizable in any response. */
let typed: Record<'street' | 'company' | 'notes' | 'phone' | 'email', string>
let saved: PickupAddress

const stored = () =>
  prisma.user.findUniqueOrThrow({
    where: { id: fx.managedId },
    select: { pickupAddress: true, pickupAddressUpdatedAt: true },
  })

test.beforeAll(async ({}, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const password = `Artist-${fx.tag}-9!`
  // Public, so its public pages exist: the leak test reads them.
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: { password: await bcrypt.hash(password, 10), published: true },
    select: { email: true, handler: true },
  })
  artist = { email: user.email as string, password, handler: user.handler }
  const artwork = await prisma.artwork.findUniqueOrThrow({
    where: { id: fx.managedArtworkId },
    select: { slug: true },
  })
  artworkSlug = artwork.slug
  typed = {
    street: `Rua Secreta ${fx.tag}`,
    company: `Atelier Secreto ${fx.tag}`,
    notes: `Ring the secret bell ${fx.tag}`,
    phone: `+351 912 ${fx.tag.replace(/\D/g, '').padEnd(6, '7').slice(0, 6)}`,
    email: `secret-pickup-${fx.tag}@example.com`,
  }
})

test.afterAll(async () => {
  await teardownGalleristFixture(fx)
})

const replaySave = async (
  api: APIRequestContext,
  { artistId, address, seenAt }: { artistId: string; address: unknown; seenAt: string | null },
) => {
  const response = await api.post(PAGE, {
    headers: {
      accept: 'text/x-component',
      'content-type': 'text/plain;charset=UTF-8',
      'next-action': saveAction,
    },
    data: JSON.stringify([{ artistId, seenAt, address }]),
  })
  return response.text()
}

/** No response here holds anything the artist typed (and an API never even names the field). */
async function expectNoLeak(api: APIRequestContext, who: string, paths: string[]) {
  for (const path of paths) {
    const response = await api.get(path)
    expect(response.ok(), `${who}: ${path} answered ${response.status()}`).toBe(true)
    const body = await response.text()
    for (const value of Object.values(typed)) {
      expect(body, `${who}: ${path} returned "${value}"`).not.toContain(value)
    }
    if (path.startsWith('/api/')) expect(body, `${who}: ${path}`).not.toContain('pickupAddress')
  }
}

/** The address lookup, answered here: no Google in the tests. */
async function mockLookup(page: Page) {
  await page.route('**/api/checkout/address-lookup', async (route) => {
    const { kind } = route.request().postDataJSON() as { kind: string }
    // Slow enough to type in another field meanwhile.
    if (kind === 'details') await new Promise((resolve) => setTimeout(resolve, 600))
    await route.fulfill({
      json:
        kind === 'suggest'
          ? {
              ok: true,
              suggestions: [
                { placeId: 'p1', primary: typed.street, secondary: 'Lisbon, Portugal' },
              ],
            }
          : {
              ok: true,
              address: {
                address1: typed.street,
                address2: '',
                city: 'Lisbon',
                stateOrRegion: '',
                postalCode: '1200-690',
                countryCode: 'PT',
              },
            },
    })
  })
}

// ── The rules, without a browser ──────────────────────────────────────────

const VALID: PickupAddress = {
  contactName: 'Ana Ferreira',
  line1: 'Rua das Janelas Verdes 45',
  city: 'Lisbon',
  postalCode: '1200-690',
  country: 'PT',
  phone: '+351 912 345 678',
  email: 'ana@example.com',
  days: ['mon', 'fri'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
}

test('an address is stored clean, and refused when a courier could not use it', () => {
  expect(parsePickupAddress(VALID)).toEqual(VALID)
  // Blank optional lines are left out, not stored empty; unknown keys never get in.
  expect(
    parsePickupAddress({ ...VALID, company: '  ', line2: '', accessNotes: '\n', admin: true }),
  ).toEqual(VALID)
  // The days keep the week's order, once each.
  expect(parsePickupAddress({ ...VALID, days: ['fri', 'mon', 'fri'] })?.days).toEqual([
    'mon',
    'fri',
  ])
  expect(parsePickupAddress({ ...VALID, accessNotes: 'Ring twice.\nMind the step.' })).toEqual({
    ...VALID,
    accessNotes: 'Ring twice.\nMind the step.',
  })

  const bad: [string, unknown][] = [
    ['nothing', null],
    ['no contact', { ...VALID, contactName: ' ' }],
    ['no street', { ...VALID, line1: '' }],
    ['no city', { ...VALID, city: '' }],
    ['a postal code with no digit', { ...VALID, postalCode: 'abc' }],
    ['a bad phone', { ...VALID, phone: 'call me' }],
    ['a bad email', { ...VALID, email: 'ana@' }],
    ['a country we do not collect from', { ...VALID, country: 'BR' }],
    ['no day', { ...VALID, days: [] }],
    ['a day that is not one', { ...VALID, days: ['sun'] }],
    ['hours the wrong way round', { ...VALID, from: '17:00', to: '10:00' }],
    ['no time at all', { ...VALID, from: '10:00', to: '10:00' }],
    ['an hour that is not offered', { ...VALID, from: '03:07' }],
    ['no way out', { ...VALID, exit: undefined }],
    ['a way out that is not one', { ...VALID, exit: 'window' }],
    ['a huge line', { ...VALID, line1: 'x'.repeat(5000) }],
    ['huge notes', { ...VALID, accessNotes: 'x'.repeat(5000) }],
    ['an object for a line', { ...VALID, line1: { a: 1 } }],
  ]
  for (const [why, input] of bad) expect(parsePickupAddress(input), why).toBeNull()
  expect(PICKUP_COUNTRIES).toContain('ES')
})

// ── The artist ────────────────────────────────────────────────────────────

test('the artist adds it from their profile, with an address suggestion, and reads it back', async ({
  browser,
}) => {
  const context = await signInWithCredentials(browser, baseURL, artist)
  const page = await context.newPage()
  try {
    await seedCookieConsent(page)
    await mockLookup(page)

    await page.goto('/dashboard/profile')
    await page.getByRole('link', { name: 'Add pickup address' }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pickup address for originals' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Profile', exact: true }).first()).toBeVisible()

    // Silent while filling in; every problem at once on Save, and nothing is stored.
    const save = page.getByRole('button', { name: 'Save pickup address' })
    await expect(page.getByText('Please choose a country.')).toHaveCount(0)
    await save.click()
    for (const message of [
      'Please choose a country.',
      'Please enter the street address.',
      'Please enter a city.',
      'Please enter a valid postal code.',
      'Please enter a valid phone number.',
      'Please choose how the parcel gets out.',
      'Please confirm someone will be there.',
    ]) {
      await expect(page.getByText(message)).toBeVisible()
    }
    expect((await stored()).pickupAddress).toBeNull()

    await page.getByLabel('Country').selectOption('PT')
    await page.getByLabel('Contact name').fill('Ana Ferreira')

    const address = page.getByLabel('Address', { exact: true })
    const suggestion = page.getByRole('option', { name: new RegExp(typed.street) })
    // With no Maps key the field is a plain one (as the checkout's): type it all.
    if (process.env.GOOGLE_MAPS_API_KEY) {
      await address.pressSequentially('Rua Sec')
      await suggestion.click()
      // Typed while the suggestion is still being looked up: kept.
      await page.getByLabel('Studio or company (optional)').fill(typed.company)
      await expect(address).toHaveValue(typed.street)
      await expect(page.getByLabel('Postal code')).toHaveValue('1200-690')
      await expect(page.getByLabel('City')).toHaveValue('Lisbon')
      await expect(page.getByLabel('Studio or company (optional)')).toHaveValue(typed.company)
    } else {
      await page.getByLabel('Studio or company (optional)').fill(typed.company)
      await address.fill(typed.street)
      await page.getByLabel('Postal code').fill('1200-690')
      await page.getByLabel('City').fill('Lisbon')
    }
    await page.getByLabel('Phone, for the courier').fill(typed.phone)
    await page.getByLabel('Email for pickup notices').fill(typed.email)

    const days = page.getByRole('group', { name: 'When can the courier come?' })
    await expect(days.getByRole('button', { name: 'Friday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await days.getByRole('button', { name: 'Friday' }).click()
    await days.getByRole('button', { name: 'Saturday' }).click()
    await page.getByLabel('Until').selectOption('18:30')

    // One way out at a time; the van is its own answer.
    const exit = page.getByRole('group', { name: 'Getting the parcel out' })
    await exit.getByRole('button', { name: 'Stairs only' }).click()
    await exit.getByRole('button', { name: 'Elevator' }).click()
    await exit.getByRole('button', { name: 'Large van can park nearby' }).click()
    await expect(exit.getByRole('button', { name: 'Stairs only' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await page.getByLabel('Notes for the courier (optional)').fill(typed.notes)
    await page.getByRole('checkbox', { name: /will be there to hand over the parcel/ }).check()

    const sent = page.waitForRequest((r) => r.postData()?.includes('contactName') ?? false)
    await save.click()
    saveAction = (await sent).headers()['next-action']
    await expect(page.getByText('Pickup address saved.')).toBeVisible()

    saved = {
      contactName: 'Ana Ferreira',
      company: typed.company,
      line1: typed.street,
      city: 'Lisbon',
      postalCode: '1200-690',
      country: 'PT',
      phone: typed.phone,
      email: typed.email,
      days: ['mon', 'tue', 'wed', 'thu', 'sat'],
      from: '10:00',
      to: '18:30',
      exit: 'elevator',
      vanCanPark: true,
      accessNotes: typed.notes,
    }
    const row = await stored()
    expect(row.pickupAddress).toEqual(saved)
    expect(row.pickupAddressUpdatedAt).not.toBeNull()

    // Read back, by them.
    await page.reload()
    await expect(address).toHaveValue(typed.street)
    await expect(page.getByLabel('Until')).toHaveValue('18:30')
    await expect(page.getByLabel('Notes for the courier (optional)')).toHaveValue(typed.notes)
    await page.goto('/dashboard/profile')
    await expect(page.getByRole('link', { name: 'Edit pickup address' })).toBeVisible()
    // The profile itself says one is there, not what it is.
    await expectNoLeak(context.request, 'the artist', [
      '/dashboard/profile',
      `/api/users/${fx.managedId}`,
      `/api/artworks?userId=${fx.managedId}`,
    ])
    // And the words are findable where they should be, so "not found" below means something.
    const own = await (await context.request.get(PAGE)).text()
    for (const value of Object.values(typed)) expect(own).toContain(value)
  } finally {
    await context.close()
  }

  // The log says it changed, never what to.
  const events = await prisma.auditEvent.findMany({
    where: { action: 'artist.pickup-address', recordId: fx.managedId },
  })
  expect(events).toHaveLength(1)
  for (const value of Object.values(typed)) expect(JSON.stringify(events)).not.toContain(value)
})

// ── The super admin ───────────────────────────────────────────────────────

test('the super admin, viewing as the artist, reads and corrects it', async ({ browser }) => {
  const admin = await adminApi(browser, baseURL)
  try {
    expect((await viewAs(admin.request, fx.managedId)).status()).toBe(204)
    expect(await (await admin.request.get(PAGE)).text()).toContain(typed.street)

    const before = await stored()
    const seenAt = before.pickupAddressUpdatedAt?.toISOString() ?? null
    const corrected = { ...saved, contactName: 'Ana F.' }
    expect(
      await replaySave(admin.request, { artistId: fx.managedId, seenAt, address: corrected }),
    ).toContain('"ok":true')
    expect((await stored()).pickupAddress).toEqual(corrected)

    // A form opened before that save would undo it: refused.
    expect(
      await replaySave(admin.request, { artistId: fx.managedId, seenAt, address: saved }),
    ).toContain('"ok":false')
    expect((await stored()).pickupAddress).toEqual(corrected)

    // A form opened as one artist never saves onto another (the view was switched in another tab).
    expect((await viewAs(admin.request, fx.outsideId)).status()).toBe(204)
    expect(
      await replaySave(admin.request, { artistId: fx.managedId, seenAt: null, address: saved }),
    ).toContain('"ok":false')
    const other = await prisma.user.findUniqueOrThrow({
      where: { id: fx.outsideId },
      select: { pickupAddress: true },
    })
    expect(other.pickupAddress).toBeNull()

    // A tampered address is refused by the server too.
    expect((await viewAs(admin.request, fx.managedId)).status()).toBe(204)
    const now = (await stored()).pickupAddressUpdatedAt?.toISOString() ?? null
    expect(
      await replaySave(admin.request, {
        artistId: fx.managedId,
        seenAt: now,
        address: { ...saved, country: 'BR' },
      }),
    ).toContain('"ok":false')
    expect((await stored()).pickupAddress).toEqual(corrected)
    saved = corrected
  } finally {
    await stopViewingAs(admin.request)
    await admin.close()
  }
})

// ── Everyone else ─────────────────────────────────────────────────────────

/** Viewing as the artist: the page says who may see it, every other page is clean, no save. */
async function expectRefusedAsArtist(context: BrowserContext, who: string) {
  const api = context.request
  const page = await context.newPage()
  await page.goto(PAGE)
  await expect(page.getByText(REFUSED), who).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save pickup address' })).toHaveCount(0)
  // Nor a way in from the profile.
  await page.goto('/dashboard/profile')
  await expect(page.getByText('only the artist adds it and sees it here'), who).toBeVisible()
  await expect(page.getByRole('link', { name: /pickup address$/ })).toHaveCount(0)
  await page.close()
  await expectNoLeak(api, who, [
    PAGE,
    '/dashboard',
    '/dashboard/profile',
    '/dashboard/artworks',
    `/api/users/${fx.managedId}`,
    `/api/artworks?userId=${fx.managedId}`,
    `/api/artworks/${fx.managedArtworkId}`,
  ])
  // The same request the artist's own browser sent.
  const { pickupAddressUpdatedAt } = await stored()
  const answer = await replaySave(api, {
    artistId: fx.managedId,
    seenAt: pickupAddressUpdatedAt?.toISOString() ?? null,
    address: { ...saved, contactName: 'Someone else' },
  })
  expect(answer, who).toContain('"ok":false')
  for (const value of Object.values(typed)) expect(answer, who).not.toContain(value)
  expect((await stored()).pickupAddress, who).toEqual(saved)
}

test('their gallerist never sees it, not even viewing as the artist', async ({ browser }) => {
  const gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  try {
    await expectNoLeak(gallerist.request, 'gallerist', [
      '/gallerist',
      '/gallerist/artists',
      '/gallerist/exhibitions',
      `/gallerist/exhibitions/${fx.managedExhibitionId}`,
      '/gallerist/sales',
      '/api/gallerist/overview',
    ])
    expect((await viewAs(gallerist.request, fx.managedId)).status()).toBe(204)
    await expectRefusedAsArtist(gallerist, 'gallerist as the artist')
  } finally {
    await gallerist.close()
  }
})

test('nor the owner while viewing as that gallerist', async ({ browser }) => {
  const admin = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
  try {
    expect((await viewAs(admin.request, fx.galleristId)).status()).toBe(204)
    expect((await viewAs(admin.request, fx.managedId)).status()).toBe(204)
    await expectRefusedAsArtist(admin, 'the owner as the gallerist, as the artist')
  } finally {
    await stopViewingAs(admin.request)
    await stopViewingAs(admin.request)
    await admin.close()
  }
})

test('nor an admin who is not the super admin', async ({ browser }) => {
  const admin = await signInAsPlainAdmin(browser, baseURL)
  try {
    await expectNoLeak(admin.request, 'admin', [
      '/api/users',
      `/api/users/${fx.managedId}`,
      '/admin/users',
      '/api/admin/gallerists',
      `/api/admin/gallerists/${fx.galleristId}`,
      '/admin/gallerists',
      `/admin/gallerists/${fx.galleristId}`,
      '/admin/audit-log',
    ])
    expect((await viewAs(admin.request, fx.managedId)).status()).toBe(204)
    await expectRefusedAsArtist(admin.page.context(), 'admin as the artist')
  } finally {
    await admin.close()
  }
})

test('nor a visitor, on any public page or API', async ({ playwright }) => {
  const visitor = await playwright.request.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  })
  try {
    await expectNoLeak(visitor, 'visitor', [
      '/artists',
      `/artists/${artist.handler}`,
      `/artworks/${artworkSlug}`,
      `/api/artworks/by-slug/${artworkSlug}`,
      `/api/artworks/${fx.managedArtworkId}`,
      `/api/artworks?userId=${fx.managedId}`,
    ])
    // The page itself sends them to the login, and the save refuses them.
    const page = await visitor.get(PAGE)
    expect(await page.text()).not.toContain(typed.street)
    expect((await visitor.get(`/api/users/${fx.managedId}`)).status()).toBe(401)
    await replaySave(visitor, {
      artistId: fx.managedId,
      seenAt: null,
      address: { ...saved, contactName: 'A visitor' },
    })
    expect((await stored()).pickupAddress).toEqual(saved)
  } finally {
    await visitor.dispose()
  }
})
