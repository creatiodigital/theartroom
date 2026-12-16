import { test, expect, type APIRequestContext } from '@playwright/test'

import { Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'

import { fixtures, routes } from './fixtures'
import { putOriginalsOnSale } from './originals-switch'

/**
 * A unique piece's private fields (docs/unique-sales UQ1): its price (public only once approved and
 * at or under the cap), the lowest the gallery accepts, the piece's own commission and its note, the
 * review note, the address it ships from, and the artist's own price when sold elsewhere. And the
 * artist's pickup address.
 *
 *   - The public never sees any of them: no page, no public API.
 *   - The artist's dashboard never returns the admin's own (lowest price, commission override).
 *
 * They are left out by the Prisma client itself (`PRIVATE_ARTWORK_OMIT` and `PRIVATE_USER_OMIT` in
 * src/lib/prisma.ts), so a page that spreads a whole row into its props (the artwork page does)
 * cannot leak them. This spec puts recognizable values on a throwaway featured work of the fixture
 * artist and looks for them, and for the field names, in every response.
 */

// Originals on sale to visitors while this runs (docs/unique-sales UQ16); the owner's value is put
// back after.
let restoreOriginalsSwitch: (() => Promise<void>) | undefined
test.beforeAll(async () => {
  restoreOriginalsSwitch = await putOriginalsOnSale()
})
test.afterAll(async () => {
  await restoreOriginalsSwitch?.()
})

const PRICE = 7_654_321
const LOWEST = 6_543_210
const ELSEWHERE = 5_432_109
const OVERRIDE_PCT = 37.5
const OVERRIDE_NOTE = 'E2E-override-note-91827'
const REVIEW_NOTE = 'E2E-review-note-91827'
const SHIP_FROM_LINE = 'E2E-ship-from-street-91827'
const PICKUP_LINE = 'E2E-pickup-street-91827'

const address = (line1: string) => ({
  contactName: 'E2E',
  line1,
  city: 'Vienna',
  postalCode: '1010',
  country: 'AT',
  phone: '+430000000',
})

const PRIVATE_FIELDS = {
  priceCents: PRICE,
  lowestPriceCents: LOWEST,
  commissionPctOverride: OVERRIDE_PCT,
  commissionOverrideNote: OVERRIDE_NOTE,
  uniqueReviewNote: REVIEW_NOTE,
  shipFromAddress: address(SHIP_FROM_LINE),
  soldElsewherePriceCents: ELSEWHERE,
}
const PRIVATE_KEYS = Object.keys(PRIVATE_FIELDS)
// A limited edition's variants have a public `priceCents` of their own, so in a response the piece's
// price is looked for by its value, not its name.
const KEYS_IN_RESPONSES = [...PRIVATE_KEYS.filter((key) => key !== 'priceCents'), 'pickupAddress']
const VALUES = [PRICE, LOWEST, ELSEWHERE, OVERRIDE_NOTE, REVIEW_NOTE, SHIP_FROM_LINE, PICKUP_LINE]

let artwork: { id: string; slug: string; userId: string }
let pickupBefore: Prisma.JsonValue = null

test.beforeAll(async () => {
  const base = await prisma.artwork.findUnique({
    where: { slug: fixtures.artworkSlug },
    select: {
      userId: true,
      imageUrl: true,
      originalWidth: true,
      originalHeight: true,
      user: { select: { pickupAddress: true } },
    },
  })
  if (!base) throw new Error(`Fixture artwork "${fixtures.artworkSlug}" not found — check dev DB`)
  pickupBefore = base.user.pickupAddress
  const slug = `e2e-private-prices-${Date.now().toString(36)}`
  artwork = await prisma.artwork.create({
    data: {
      name: 'E2E Private Prices',
      title: 'E2E Private Prices',
      slug,
      userId: base.userId,
      imageUrl: base.imageUrl,
      originalWidth: base.originalWidth,
      originalHeight: base.originalHeight,
      featured: true,
      uniqueEnabled: true,
      ...PRIVATE_FIELDS,
    },
    select: { id: true, slug: true, userId: true },
  })
  await prisma.user.update({
    where: { id: base.userId },
    data: { pickupAddress: address(PICKUP_LINE) },
    select: { id: true },
  })
})

test.afterAll(async () => {
  if (!artwork) return
  await prisma.user.update({
    where: { id: artwork.userId },
    data: { pickupAddress: pickupBefore ?? Prisma.DbNull },
    select: { id: true },
  })
  await prisma.artwork.delete({ where: { id: artwork.id } }).catch(() => {})
})

async function expectNoPrivate(
  request: APIRequestContext,
  path: string,
  keys: string[],
  values: (string | number)[],
) {
  const res = await request.get(path)
  expect(res.ok(), `${path} answered ${res.status()}`).toBe(true)
  const body = await res.text()
  for (const key of keys) expect(body, `${path} returned ${key}`).not.toContain(key)
  for (const value of values) expect(body, `${path} returned ${value}`).not.toContain(String(value))
}

test('the client leaves the private fields out of every query unless one names them', async () => {
  const row = await prisma.artwork.findUnique({
    where: { id: artwork.id },
    include: { user: true },
  })
  for (const key of PRIVATE_KEYS) expect(Object.keys(row ?? {})).not.toContain(key)
  expect(Object.keys(row?.user ?? {})).not.toContain('pickupAddress')

  const named = await prisma.artwork.findUnique({
    where: { id: artwork.id },
    select: {
      priceCents: true,
      lowestPriceCents: true,
      commissionPctOverride: true,
      commissionOverrideNote: true,
      uniqueReviewNote: true,
      shipFromAddress: true,
      soldElsewherePriceCents: true,
    },
  })
  expect(named).toEqual(PRIVATE_FIELDS)
})

test('no public page or API returns them', async ({ request }) => {
  const exhibition = await prisma.exhibition.findFirst({
    where: { url: fixtures.exhibitionSlug },
    select: { url: true },
  })
  const paths = [
    routes.artwork(artwork.slug),
    `/api/artworks/by-slug/${artwork.slug}`,
    `/api/artworks/${artwork.id}`,
    // The library read answers visitors too (an artist's public works).
    `/api/artworks?userId=${artwork.userId}`,
    routes.artistProfile(),
    routes.exhibition(),
    ...(exhibition ? [`/api/exhibitions/by-url/${exhibition.url}`] : []),
  ]
  for (const path of paths) {
    await expectNoPrivate(request, path, KEYS_IN_RESPONSES, VALUES)
  }
})

test("the artist's dashboard never returns what only the admin sees", async ({
  playwright,
  baseURL,
}) => {
  const artist = await playwright.request.newContext({
    baseURL,
    storageState: 'e2e/.auth/artist.json',
  })
  try {
    for (const path of [`/api/artworks?userId=${artwork.userId}`, `/api/artworks/${artwork.id}`]) {
      await expectNoPrivate(
        artist,
        path,
        ['lowestPriceCents', 'commissionPctOverride', 'commissionOverrideNote'],
        [LOWEST, OVERRIDE_NOTE],
      )
    }
  } finally {
    await artist.dispose()
  }
})
