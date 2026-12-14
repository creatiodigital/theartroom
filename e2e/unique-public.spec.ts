import { expect, test, type Locator, type Page } from '@playwright/test'

import { renderInquiryAdminNotificationEmail } from '@/lib/emails/inquiryAdminNotification'
import { validateInquiry } from '@/lib/inquiry/validateInquiry'
import prisma from '@/lib/prisma'
import { publicPriceCents } from '@/lib/uniqueSales/publicOriginal'

import { seedCookieConsent } from './consent-helpers'
import {
  setupGalleristFixture,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * The originals' public pages (docs/unique-sales UQ6): nothing of a piece before it is approved, its
 * price only at or under the Buy original cap, where it ships from as a city and a country and never the
 * address, the original before its print, the Originals and How to buy pages and the menu. Nobody
 * signs in here: everything is what a visitor gets. The 3D views are never started (no WebGL).
 */

test.describe.configure({ mode: 'default' })

const CAP = 200_000
const PRICE = 145_300
/** Above the cap: none of its spellings may be anywhere. */
const HIGH = 734_500
const HIGH_SPELLINGS = ['7,345', '7.345', '7345', '734500']
const PRICE_SPELLINGS = ['1,453', '1453', '145300']

const CITY = 'E2E Vila Nova'
const PRIVATE = {
  contactName: 'E2E Contacto Secreto 60213',
  company: 'E2E Estudio Secreto 60213',
  line1: 'E2E Rua Secreta 60213',
  line2: 'E2E Porta Secreta 60213',
  postalCode: '4000-602',
  phone: '+351 912 602 130',
  email: 'e2e-secret-60213@example.com',
  accessNotes: 'E2E toca no 60213',
}
const ADDRESS = {
  ...PRIVATE,
  city: CITY,
  country: 'PT',
  days: ['mon'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
}
/** Its own address: this one is used instead of the artist's. */
const OTHER_CITY = 'E2E Aveiro Norte'
const OTHER_ADDRESS = { ...ADDRESS, line1: 'E2E Armazem Secreto 60213', city: OTHER_CITY }

const CARE_LINE = 'E2E dust with a dry soft brush 60213'
const MARKS = 'E2E a small scratch, top left 60213'
const INTERNAL_NOTE = 'E2E internal commission note 60213'
const REVIEW_NOTE = 'E2E review note 60213'
const CARE = [
  'ready_to_hang',
  'hang_wire',
  'assembly_none',
  'indoor_only',
  'fragile_none',
  'matte',
  'framed:E2E natural oak',
  'edges_painted',
  'signed_back',
  'condition_marks',
  `care:${CARE_LINE}`,
]

let fx: GalleristFixture
let id: string
let slug: string
let title: string
let objectId: string
let objectSlug: string
let objectTitle: string
let capBefore: number | null = null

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
      uniqueReviewNote: REVIEW_NOTE,
      commissionOverrideNote: INTERNAL_NOTE,
      technique: '<p>Oil on linen 60213</p>',
      heightCm: 60,
      widthCm: 45,
      depthCm: 3,
      weightKg: 2.6,
      packingType: 'framed',
      displayCare: CARE,
      conditionNote: MARKS,
      printEnabled: false,
      printPriceCents: null,
      shipFromAddress: undefined,
      ...data,
    },
    select: { id: true },
  })

/** Everything a visitor can fetch that could speak of the piece. */
const reads = (theSlug = slug) => [
  `/artworks/${theSlug}`,
  `/api/artworks/by-slug/${theSlug}`,
  `/api/artworks/by-slug/${theSlug}/object`,
  '/originals',
  `/artists/e2e-managed-${fx.tag}`,
  '/sitemap.xml',
]

test.beforeAll(async () => {
  capBefore =
    (
      await prisma.siteSettings.findUnique({
        where: { id: 1 },
        select: { originalsBuyNowCapCents: true },
      })
    )?.originalsBuyNowCapCents ?? null
  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: { originalsBuyNowCapCents: CAP },
    create: { id: 1, originalsBuyNowCapCents: CAP },
    select: { id: true },
  })
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  title = `Tidal ${fx.tag}`
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { published: true, pickupAddress: ADDRESS, pickupAddressUpdatedAt: new Date() },
    select: { id: true },
  })
  slug = (
    await prisma.artwork.update({
      where: { id },
      data: { title, year: '2025', featured: true, imageUrl: `https://example.invalid/${id}.webp` },
      select: { slug: true },
    })
  ).slug
  objectTitle = `Vessel ${fx.tag}`
  const object = await prisma.artwork.create({
    data: {
      userId: fx.managedId,
      artworkType: 'object',
      name: objectTitle,
      title: objectTitle,
      slug: `e2e-vessel-${fx.tag}`,
      imageUrl: `https://example.invalid/${fx.tag}-vessel.webp`,
    },
    select: { id: true, slug: true },
  })
  objectId = object.id
  objectSlug = object.slug
  await prisma.artworkMedia.createMany({
    data: ['front', 'back'].map((role, order) => ({
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-${role}.webp`,
      role,
      order,
    })),
  })
})

test.afterAll(async () => {
  if (capBefore !== null) {
    await prisma.siteSettings.update({
      where: { id: 1 },
      data: { originalsBuyNowCapCents: capBefore },
      select: { id: true },
    })
  }
  await teardownGalleristFixture(fx)
})

// ── The price ─────────────────────────────────────────────────────────────

test('a price is public only while the piece is available, shown, and at or under the cap', () => {
  const piece = {
    priceCents: CAP,
    buyNowShown: true,
    originalStatus: 'available',
    shipsFromCountry: 'PT',
  }
  expect(publicPriceCents(piece, CAP)).toBe(CAP)
  expect(publicPriceCents({ ...piece, priceCents: CAP + 1 }, CAP)).toBeNull()
  expect(publicPriceCents({ ...piece, buyNowShown: false }, CAP)).toBeNull()
  expect(publicPriceCents({ ...piece, originalStatus: 'reserved' }, CAP)).toBeNull()
  expect(publicPriceCents({ ...piece, originalStatus: 'sold' }, CAP)).toBeNull()
  expect(publicPriceCents({ ...piece, priceCents: null }, CAP)).toBeNull()
  // Nor when our insurer doesn't cover where it ships from (UQ8).
  expect(publicPriceCents({ ...piece, shipsFromCountry: 'CH' }, CAP)).toBe(CAP)
  expect(publicPriceCents({ ...piece, shipsFromCountry: 'MX' }, CAP)).toBeNull()
  expect(publicPriceCents({ ...piece, shipsFromCountry: null }, CAP)).toBeNull()
})

test('above the cap the price is nowhere', async ({ request }) => {
  for (const data of [
    { priceCents: HIGH },
    { priceCents: HIGH, printEnabled: true, printPriceCents: 10_000 },
  ]) {
    await set(data)
    for (const path of reads()) {
      const body = await (await request.get(path)).text()
      for (const spelling of HIGH_SPELLINGS) expect(body, path).not.toContain(spelling)
    }
    const page = await (await request.get(`/artworks/${slug}`)).text()
    expect(page).toContain('Inquire to buy')
  }
})

test('nor once it is hidden, reserved or sold', async ({ request }) => {
  for (const data of [
    { buyNowShown: false },
    { originalStatus: 'reserved' },
    { originalStatus: 'sold' },
  ]) {
    await set(data)
    for (const path of reads()) {
      const body = await (await request.get(path)).text()
      for (const spelling of PRICE_SPELLINGS) {
        expect(body, `${JSON.stringify(data)} ${path}`).not.toContain(spelling)
      }
    }
  }
})

// ── Only approved pieces ──────────────────────────────────────────────────

test('nothing of a piece is public until it is approved', async ({ request }) => {
  // On first: the same checks must be able to see it.
  await set()
  const approved = await (await request.get(`/artworks/${slug}`)).text()
  for (const shown of [CARE_LINE, MARKS, CITY, 'Inquire to buy', '€1,453', `${id}-back.webp`]) {
    expect(approved, shown).toContain(shown)
  }
  expect(await (await request.get('/originals')).text()).toContain(title)

  for (const data of [
    { uniqueReview: 'draft' },
    { uniqueReview: 'submitted' },
    { uniqueReview: 'changes_requested' },
    { uniqueEnabled: false },
  ]) {
    await set(data)
    for (const path of reads()) {
      const body = await (await request.get(path)).text()
      for (const hidden of [
        ...PRICE_SPELLINGS,
        CARE_LINE,
        MARKS,
        CITY,
        'Inquire to buy this work',
        `${id}-back.webp`,
      ]) {
        expect(body, `${JSON.stringify(data)} ${path} ${hidden}`).not.toContain(hidden)
      }
    }
    expect(await (await request.get('/originals')).text()).not.toContain(title)
    const api = await (await request.get(`/api/artworks/by-slug/${slug}`)).json()
    expect(api.original).toBeNull()
  }
})

test('an unpublished artist’s piece is not public', async ({ request }) => {
  await set()
  const publish = (published: boolean) =>
    prisma.user.update({ where: { id: fx.managedId }, data: { published }, select: { id: true } })
  await publish(false)
  try {
    expect(await (await request.get('/originals')).text()).not.toContain(title)
    expect((await request.get(`/artworks/${slug}`)).status()).toBe(404)
    expect((await request.get(`/api/artworks/by-slug/${slug}`)).status()).toBe(404)
  } finally {
    await publish(true)
  }
})

test('the address never leaves: a city and a country, nothing else', async ({ request }) => {
  const secrets = [
    ...Object.values(PRIVATE),
    OTHER_ADDRESS.line1,
    INTERNAL_NOTE,
    REVIEW_NOTE,
    'shipFromAddress',
    'pickupAddress',
    'commissionPct',
  ]
  for (const [artworkId, artworkSlug] of [
    [id, slug],
    [objectId, objectSlug],
  ]) {
    for (const [own, city] of [
      [undefined, CITY],
      [OTHER_ADDRESS, OTHER_CITY],
    ] as const) {
      await set({ shipFromAddress: own, printEnabled: false }, artworkId)
      for (const path of reads(artworkSlug)) {
        const body = await (await request.get(path)).text()
        for (const secret of secrets) expect(body, `${path} ${secret}`).not.toContain(secret)
      }
      const page = await (await request.get(`/artworks/${artworkSlug}`)).text()
      expect(page).toContain(`${city}, Portugal`)
    }
  }
})

// ── The artwork page ──────────────────────────────────────────────────────

/** The photos, without the network. */
async function open(page: Page, path: string) {
  await seedCookieConsent(page)
  await page.route('https://example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="450" height="600"><rect width="450" height="600" fill="#8aa"/></svg>',
    }),
  )
  expect((await page.goto(path))?.status(), path).toBe(200)
}
const isAbove = async (first: Locator, second: Locator) => {
  const [a, b] = [await first.boundingBox(), await second.boundingBox()]
  return Boolean(a && b && a.y + a.height <= b.y)
}

test('the original comes first, its print below', async ({ page }) => {
  await set({ shipFromAddress: OTHER_ADDRESS, printEnabled: true, printPriceCents: 10_000 })
  await open(page, `/artworks/${slug}`)

  const original = page.getByRole('region', { name: 'Original · unique work' })
  const print = page.getByRole('region', { name: 'Print · reproduction' })
  await expect(original.getByText('Available', { exact: true })).toBeVisible()
  await expect(original.getByText('€1,453')).toBeVisible()
  await expect(original.getByRole('button', { name: 'Inquire to buy' })).toBeVisible()
  await expect(print.getByRole('button', { name: 'Order a print' })).toBeVisible()
  await expect(print.getByText('Not the original.')).toBeVisible()
  expect(await isAbove(original, print)).toBe(true)
  // Buy original is phase 5: never offered before it exists.
  await expect(page.getByText(/buy (now|original)/i)).toHaveCount(0)

  await expect(page.getByText('60 × 45 × 3 cm · 2.6 kg', { exact: true })).toBeVisible()
  await expect(page.getByText('(framed)')).toHaveCount(0)
  await expect(page.getByText(`Ships from ${OTHER_CITY}, Portugal`)).toBeVisible()
  await expect(page.getByRole('link', { name: 'How to buy an original' })).toHaveAttribute(
    'href',
    '/how-to-buy',
  )

  // The print's own returns never read as the original's.
  const aboutPrint = page.getByRole('region', { name: 'About the print' })
  await expect(aboutPrint.getByRole('button', { name: 'Returns' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Returns' })).toHaveCount(1)

  const care = page.getByRole('region', { name: 'Display and care' })
  await expect(care.getByText('Ready to hang')).toBeVisible()
  await expect(care.getByText(CARE_LINE)).toBeVisible()
  const condition = page.getByRole('region', { name: 'Condition and details' })
  await expect(condition.getByText(MARKS)).toBeVisible()
  await expect(condition.getByText('2.6 kg')).toBeVisible()
  await expect(condition.getByText('Back', { exact: true })).toBeVisible()

  // Every view of the piece, the 3D one last; none of them is the print's.
  const views = page.getByRole('group', { name: 'Views of the work' }).first()
  const labels = await views
    .getByRole('button')
    .evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('aria-label')))
  expect(labels).toEqual(['Cover', 'Front', 'Back', 'View in 3D'])
})

test('the drawing gives the real sizes, in the visitor’s unit', async ({ page }) => {
  await set()
  await open(page, `/artworks/${slug}`)
  const real = page.getByRole('region', { name: 'Real size' })
  const front = real.getByRole('img', { name: /^Front/ })
  const side = real.getByRole('img', { name: /^Side/ })
  for (const label of ['60 cm', '45 cm']) {
    await expect(front.getByText(label, { exact: true })).toBeVisible()
  }
  await expect(side.getByText('3 cm', { exact: true })).toBeVisible()

  // To scale: the front has the piece's own shape, and the side its depth.
  const box = async (part: string) =>
    (await real.locator(`[data-part="${part}"]`).boundingBox()) as { width: number; height: number }
  const [work, edge] = [await box('work'), await box('side')]
  expect(work.width / work.height).toBeCloseTo(45 / 60, 1)
  expect(edge.height / work.height).toBeCloseTo(1, 1)
  expect(edge.width / edge.height).toBeCloseTo(3 / 60, 1)

  await real.getByRole('radio', { name: 'in' }).click()
  await expect(front.getByText('23.6 in', { exact: true })).toBeVisible()
})

test('an Object sells its original too', async ({ page, request }) => {
  await set({}, objectId)
  await open(page, `/artworks/${objectSlug}`)
  const original = page.getByRole('region', { name: 'Original · unique work' })
  await expect(original.getByText('€1,453')).toBeVisible()
  await expect(original.getByRole('button', { name: 'Inquire to buy' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Print · reproduction' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Real size' })).toBeVisible()
  const api = await (await request.get(`/api/artworks/by-slug/${objectSlug}/object`)).json()
  expect(api.original).toMatchObject({ status: 'available', priceCents: PRICE })
})

test('reserved joins the waiting list; sold asks about similar works, prints keep selling', async ({
  page,
}) => {
  await set({ originalStatus: 'reserved' })
  await open(page, `/artworks/${slug}`)
  const original = page.getByRole('region', { name: 'Original · unique work' })
  await expect(original.getByText('Reserved', { exact: true })).toBeVisible()
  await expect(original.getByText(/waiting list/)).toBeVisible()
  await expect(original.getByRole('button', { name: 'Inquire to buy' })).toBeVisible()

  await set({ originalStatus: 'sold', printEnabled: true, printPriceCents: 10_000 })
  await page.reload()
  // "Sold out", like every piece nobody can buy any more (owner, 2026-12-14).
  await expect(original.getByRole('button', { name: 'Sold out' })).toBeDisabled()
  await expect(original.getByText('Sold', { exact: true })).toHaveCount(0)
  await expect(original.getByRole('button', { name: 'Inquire to buy' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Order a print' })).toBeVisible()
  await original.getByRole('button', { name: 'Ask about similar works' }).click()
  await expect(page.getByRole('dialog', { name: 'Ask about similar works' })).toBeVisible()
})

test('the inquiry says it is a question, and the gallery reads what it is about', async ({
  page,
}) => {
  await set()
  await open(page, `/artworks/${slug}`)
  await page.getByRole('button', { name: 'Inquire to buy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Inquire to buy this work' })
  await expect(dialog.getByText(/a question, not a purchase or a reservation/)).toBeVisible()

  let sent: Record<string, unknown> = {}
  await page.route('**/api/inquire', async (route) => {
    sent = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({ json: { success: true } })
  })
  await dialog.getByLabel('Full name').fill('E2E Visitor')
  await dialog.getByLabel('Email').fill('e2e-visitor@example.com')
  await dialog.getByLabel('Phone').fill('+34 600 000 000')
  await dialog.getByLabel('Message').fill('Is this piece still available?')
  await dialog.getByRole('button', { name: 'Send inquiry' }).click()
  await expect(dialog.getByText('Inquiry successfully sent')).toBeVisible()
  expect(sent.about).toBe('original')

  const checked = validateInquiry(sent)
  expect(checked.ok && checked.value.about).toBe('original')
  // Anything else isn't passed on.
  const other = validateInquiry({ ...sent, about: '<b>free</b>' })
  expect(other.ok && other.value.about).toBeUndefined()
  const email = renderInquiryAdminNotificationEmail({
    fullName: 'E2E',
    email: 'e2e@example.com',
    phone: '1',
    message: 'Hello',
    artworkTitle: title,
    artworkArtist: 'E2E',
    about: 'original',
  })
  expect(email.html).toContain('The original')
})

test('a work with no original on sale keeps its page', async ({ page }) => {
  await set({ uniqueEnabled: false, printEnabled: true, printPriceCents: 10_000 })
  await open(page, `/artworks/${slug}`)
  await expect(page.getByRole('button', { name: 'Order a print' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Original · unique work' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Real size' })).toHaveCount(0)
})

// ── What search engines read ──────────────────────────────────────────────

test('search data names the original, never a price for it', async ({ request }) => {
  await set()
  const html = await (await request.get(`/artworks/${slug}`)).text()
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? ''
  expect(description).toContain('The original is for sale')
  for (const spelling of PRICE_SPELLINGS) expect(description).not.toContain(spelling)
  const data = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
  expect(data.length).toBeGreaterThan(0)
  for (const [, json] of data) {
    for (const spelling of [...PRICE_SPELLINGS, '1453.00']) expect(json).not.toContain(spelling)
  }
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const path of ['/originals', '/how-to-buy', `/artworks/${slug}`]) {
    expect(sitemap).toContain(`${path}</loc>`)
  }
})

// ── The Originals page ────────────────────────────────────────────────────

test('the Originals page: available first, then reserved, then sold, with its filters', async ({
  page,
}) => {
  await set({ originalStatus: 'sold', printEnabled: true, printPriceCents: 10_000 })
  await set({ technique: '<p>Glazed stoneware 60213</p>', priceCents: HIGH }, objectId)
  await set({ originalStatus: 'reserved', technique: '<p>Ink 60213</p>' }, fx.outsideArtworkId)
  await prisma.artwork.update({
    where: { id: fx.outsideArtworkId },
    data: {
      title: `Inked ${fx.tag}`,
      imageUrl: `https://example.invalid/${fx.tag}-inked.webp`,
      user: { update: { published: true } },
    },
    select: { id: true },
  })
  await open(page, '/originals')
  await expect(page.getByRole('heading', { level: 1, name: 'Originals' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One piece, one owner' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Featured originals' })).toBeVisible()

  const card = (name: string) => page.getByRole('article').filter({ hasText: name })
  const order = (await page.getByRole('article').allInnerTexts()).map((text) => text.split('\n')[0])
  const at = (name: string) => order.findIndex((line) => line.includes(name))
  expect(at(objectTitle)).toBeGreaterThanOrEqual(0)
  expect(at(objectTitle)).toBeLessThan(at(`Inked ${fx.tag}`))
  expect(at(`Inked ${fx.tag}`)).toBeLessThan(at(title))

  await expect(card(objectTitle).getByText('Available', { exact: true })).toBeVisible()
  await expect(card(objectTitle).getByText('Inquire to buy')).toBeVisible()
  await expect(card(objectTitle).getByText(/Glazed stoneware 60213 · 60 × 45 × 3 cm/)).toBeVisible()
  await expect(card(`Inked ${fx.tag}`).getByText('Reserved', { exact: true })).toBeVisible()
  await expect(card(title).getByRole('link', { name: 'Sold out' })).toHaveAttribute(
    'href',
    `/artworks/${slug}`,
  )
  await expect(card(title).getByText('Original sold')).toHaveCount(0)
  await expect(card(title).getByText('Prints available', { exact: true })).toBeVisible()

  await page.getByRole('checkbox', { name: 'Available only' }).check()
  await expect(card(title)).toHaveCount(0)
  await expect(card(`Inked ${fx.tag}`)).toHaveCount(0)
  await expect(card(objectTitle)).toBeVisible()
  await page.getByRole('checkbox', { name: 'Available only' }).uncheck()

  await page.getByRole('button', { name: /^Medium/ }).click()
  await page.getByRole('option', { name: 'Ink 60213', exact: true }).getByRole('button').click()
  await expect(card(`Inked ${fx.tag}`)).toBeVisible()
  await expect(card(objectTitle)).toHaveCount(0)
  await page.getByRole('button', { name: /^Artist/ }).click()
  await page
    .getByRole('option', { name: `E2E Managed ${fx.tag}` })
    .getByRole('button')
    .click()
  await expect(page.getByRole('article')).toHaveCount(0)
  await expect(page.getByText('No originals match these filters.')).toBeVisible()
})

test('How to buy names both ways to buy, and marks what isn’t decided', async ({ page }) => {
  await open(page, '/how-to-buy')
  await expect(page.getByRole('heading', { level: 1, name: 'How to buy' })).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByText(/The Art Room sells online/)).toBeVisible()
  await expect(main.getByText(/a question, not a purchase or a reservation/)).toBeVisible()
  await expect(main.getByText('€2,000').first()).toBeVisible()
  await expect(
    main.getByText('[THE LIST OF COUNTRIES WE DELIVER ORIGINALS TO]', { exact: false }),
  ).toBeVisible()
  await expect(main.getByText('Buy original.', { exact: true })).toBeVisible()
  await expect(main.getByText('Inquire to buy.', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'How to buy' }),
  ).toHaveAttribute('href', '/how-to-buy')
})

test('How to buy says what the insurer asks of a buyer on delivery', async ({ page }) => {
  await open(page, '/how-to-buy')
  const delivery = page.getByRole('region', { name: 'Delivery, unpacking and damage' })
  await expect(delivery).toContainText(/signature/)
  await expect(delivery).toContainText(
    /never left with a neighbor, in a mailbox, or at a parcel shop or locker/,
  )
  await expect(delivery).toContainText(/write it on the courier’s slip before you sign/)
  await expect(delivery).toContainText(/within 48 hours of delivery/)
  await expect(delivery).toContainText(/video of the unpacking/)
  await expect(
    page.getByRole('link', { name: 'Delivery, unpacking and damage' }).first(),
  ).toHaveAttribute('href', '#delivery-and-damage')
})

test('no page tells buyers what the gallery doesn’t have: Contact says where we are', async ({
  page,
}) => {
  // Owner, 2026-12-14: repeated on every page, "no physical space" sounds like a fault.
  const notice = /physical space|in person|ask us before you buy/i
  await set()
  for (const path of ['/originals', '/how-to-buy', `/artworks/${slug}`]) {
    await open(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(notice), path).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Inquire to buy' }).click()
  await expect(page.getByRole('dialog', { name: 'Inquire to buy this work' })).toBeVisible()
  await expect(page.getByText(notice)).toHaveCount(0)

  await open(page, '/contact')
  await expect(page.getByText(/online gallery based in/)).toBeVisible()
})

// ── The menu, and the visitor rules ───────────────────────────────────────

test('the menu’s order, its selected item in the brand’s red and not underlined', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, '/originals')
  const links = page.getByRole('banner').getByRole('navigation').first().getByRole('link')
  expect((await links.allInnerTexts()).map((text) => text.toLowerCase())).toEqual([
    'exhibitions',
    'artists',
    'originals',
    'prints',
    'about',
    'contact',
  ])
  const look = (name: string) =>
    links.filter({ hasText: name }).evaluate((link) => {
      const { color, textDecorationLine, borderBottomStyle } = getComputedStyle(link)
      return { color, textDecorationLine, borderBottomStyle }
    })
  const onOriginals = await look('Originals')
  expect(onOriginals.textDecorationLine).toBe('none')
  expect(onOriginals.borderBottomStyle).toBe('none')
  expect((await look('Prints')).color).not.toBe(onOriginals.color)
  await expect(links.filter({ hasText: 'Originals' })).toHaveAttribute('aria-current', 'page')
  await page.goto('/prints')
  expect(await look('Prints')).toEqual(onOriginals)
})

test('square corners, upright titles and American words', async ({ page }) => {
  await set({ shipFromAddress: OTHER_ADDRESS, printEnabled: true, printPriceCents: 10_000 })
  for (const path of [`/artworks/${slug}`, '/originals', '/how-to-buy']) {
    await open(page, path)
    const main = page.getByRole('main')
    const rounded = await main
      .locator('button, input, [role="dialog"], section')
      .evaluateAll((els) =>
        els
          .filter((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) > 0)
          .map((el) => el.outerHTML.slice(0, 120)),
      )
    expect(rounded, path).toEqual([])
    const text = await main.innerText()
    expect(text, path).not.toMatch(
      /enquir|colour|grey|centre|metre|favourite|authoris|organis|cancelled|catalogue|judgement/i,
    )
    expect(text, path).not.toMatch(/undefined|null|NaN/)
  }
  await open(page, `/artworks/${slug}`)
  expect(
    await page
      .getByRole('heading', { level: 1 })
      .evaluate((heading) => getComputedStyle(heading).fontStyle),
  ).toBe('normal')
})
