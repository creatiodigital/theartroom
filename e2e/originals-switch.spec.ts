import { expect, test, type Page } from '@playwright/test'

import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import {
  setupGalleristFixture,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { putOriginalsOnSale, setOriginalsOnSale } from './originals-switch'
import { publicBody } from './public-body'

/**
 * The launch switch (docs/unique-sales UQ16): until the owner turns originals on, a visitor sees
 * none anywhere, and the server refuses an inquiry about one. The print of the same work sells as
 * before, and artists, gallerists and admins work as usual.
 *
 * Run it on its own: while a test here runs, originals are off for every visitor of the site.
 */

test.describe.configure({ mode: 'serial' })

const PRICE = 145_300
const PRICE_SPELLINGS = ['1,453', '1453', '145300']

let fx: GalleristFixture
let id: string
let slug: string
let restoreSwitch: () => Promise<void>

test.beforeAll(async () => {
  restoreSwitch = await putOriginalsOnSale()
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { published: true },
    select: { id: true },
  })
  slug = (
    await prisma.artwork.update({
      where: { id },
      data: {
        title: `Tidal ${fx.tag}`,
        year: '2025',
        // On its artist's page, so its own page is listed for search whatever its original does.
        featured: true,
        imageUrl: `https://example.invalid/${id}.webp`,
        uniqueEnabled: true,
        uniqueReview: 'approved',
        uniqueApprovedAt: new Date(),
        priceCents: PRICE,
        buyNowShown: true,
        originalStatus: 'available',
        technique: '<p>Oil on linen</p>',
        heightCm: 60,
        widthCm: 45,
        depthCm: 3,
        weightKg: 2.6,
        packingType: 'framed',
        // Its print sells too: that page must stay.
        printEnabled: true,
        printPriceCents: 10_000,
      },
      select: { slug: true },
    })
  ).slug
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
  await restoreSwitch?.()
  if (fx) await teardownGalleristFixture(fx)
})

async function open(page: Page, path: string) {
  await seedCookieConsent(page)
  await page.route('https://example.invalid/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="450" height="600"><rect width="450" height="600" fill="#8aa"/></svg>',
    }),
  )
  return page.goto(path)
}

/** Everything a visitor can fetch that could speak of the piece. */
const reads = () => [
  `/artworks/${slug}`,
  `/api/artworks/by-slug/${slug}`,
  `/api/artworks/by-slug/${slug}/object`,
  `/artists/e2e-managed-${fx.tag}`,
  '/sitemap.xml',
  '/',
]

const PHOTO = () => `${id}-front.webp`

test('on, the visitor finds the original: what the test below must not find', async ({
  page,
  request,
}) => {
  expect((await request.get('/originals')).status()).toBe(200)
  expect((await request.get('/how-to-buy')).status()).toBe(200)
  expect((await request.get(`/artworks/${slug}/original`)).status()).toBe(200)
  const api = await (await request.get(`/api/artworks/by-slug/${slug}`)).json()
  expect(api.original).not.toBeNull()
  expect(JSON.stringify(api)).toContain(PHOTO())
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).toContain('/originals</loc>')
  expect(sitemap).toContain(`/artworks/${slug}/original</loc>`)

  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, '/prints')
  const menu = page.getByRole('banner').getByRole('navigation').first()
  await expect(menu.getByRole('link', { name: 'Originals' })).toBeVisible()
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'How to buy' }),
  ).toBeVisible()
})

test('off, a visitor finds no original anywhere, and the print sells as before', async ({
  page,
  request,
}) => {
  await setOriginalsOnSale(false)
  try {
    for (const path of ['/originals', '/how-to-buy']) {
      expect((await request.get(path)).status(), path).toBe(404)
    }

    // The original's own address leads to the work's page, which sells its print.
    await open(page, `/artworks/${slug}/original`)
    await expect(page).toHaveURL(new RegExp(`/artworks/${slug}$`))
    await expect(page.getByRole('button', { name: 'Order a print' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Original · unique work' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Inquire to buy' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Buy original/ })).toHaveCount(0)

    const api = await (await request.get(`/api/artworks/by-slug/${slug}`)).json()
    expect(api.original).toBeNull()

    for (const path of reads()) {
      const body = await publicBody(request, path)
      for (const spelling of PRICE_SPELLINGS)
        expect(body, `${path}: ${spelling}`).not.toContain(spelling)
      expect(body, `${path}: its photos`).not.toContain(PHOTO())
      expect(body, path).not.toContain('The original is for sale')
      expect(body, path).not.toContain(`/artworks/${slug}/original`)
    }
    const sitemap = await (await request.get('/sitemap.xml')).text()
    expect(sitemap).not.toContain('/originals</loc>')
    expect(sitemap).not.toContain('/how-to-buy</loc>')
    expect(sitemap).toContain(`/artworks/${slug}</loc>`)

    // No menu item, no footer link.
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, '/prints')
    const menu = page.getByRole('banner').getByRole('navigation').first()
    await expect(menu.getByRole('link', { name: 'Prints' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Originals' })).toHaveCount(0)
    await expect(
      page.getByRole('contentinfo').getByRole('link', { name: 'Terms and conditions' }),
    ).toBeVisible()
    await expect(
      page.getByRole('contentinfo').getByRole('link', { name: 'How to buy' }),
    ).toHaveCount(0)

    // The server refuses an inquiry about an original, before reading anything else of it.
    const refused = await request.post('/api/inquire', { data: { about: 'original' } })
    expect(refused.status()).toBe(404)

    // The artist's answer page (UQ18) says nothing of any piece without the link we signed.
    const answer = await publicBody(request, '/original-sale/answer?token=e2e-not-signed')
    for (const spelling of PRICE_SPELLINGS) expect(answer).not.toContain(spelling)
    expect(answer).not.toContain(`/artworks/${slug}`)
    expect(answer).toContain('noindex')
  } finally {
    await setOriginalsOnSale(true)
  }
})

test('off, the gallery still sees its originals, and is told buyers don’t', async ({ browser }) => {
  const admin = await browser.newContext({ storageState: 'e2e/.auth/admin.json' })
  try {
    const page = await admin.newPage()
    await page.goto('/admin/unique-pieces')
    const notice = page.getByText('Originals are off for buyers')
    await expect(notice).toHaveCount(0)

    await setOriginalsOnSale(false)
    await page.reload()
    await expect(notice).toBeVisible()
    await expect(page.getByRole('link', { name: 'Turn them on' })).toHaveAttribute(
      'href',
      '/admin/pricing#originals-on-sale',
    )
  } finally {
    await setOriginalsOnSale(true)
    await admin.close()
  }
})
