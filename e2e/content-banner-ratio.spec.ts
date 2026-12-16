import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'

import { seedCookieConsent } from './consent-helpers'

/**
 * A banner uploaded in Admin › Content is shown whole, in its own proportions: in the editor's
 * preview and at the top of Originals and Prints (owner, 2026-12-14: both cut it to their own shape).
 *
 * Read-only: the pictures are swapped in the browser, so no page and no banner is written.
 */

const SHAPES = [
  { name: 'tall', width: 600, height: 900 },
  { name: 'wide', width: 1200, height: 400 },
]

const picture = ({ width, height }: { width: number; height: number }) =>
  sharp({ create: { width, height, channels: 3, background: '#8a7f70' } })
    .png()
    .toBuffer()

/** Every banner this page asks for comes back as our picture. */
async function swapBanner(page: Page, shape: { width: number; height: number }) {
  const body = await picture(shape)
  await page.route('**/pages/*/banner-*', (route) =>
    route.fulfill({ contentType: 'image/png', body }),
  )
}

// The editor loads its page twice in development; the second may still be on its way at the end.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

for (const slug of ['originals', 'prints']) {
  for (const shape of SHAPES) {
    for (const viewport of [
      { name: 'desktop', width: 1440, height: 900 },
      { name: 'phone', width: 390, height: 844 },
    ]) {
      test(`/${slug} shows a ${shape.name} banner whole on a ${viewport.name}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await seedCookieConsent(page)
        await swapBanner(page, shape)
        await page.goto(`/${slug}`)

        const banner = page.locator('main img[src*="/banner-"]')
        test.skip((await banner.count()) === 0, `no banner uploaded for ${slug} in this database`)
        // While the page streams in, the picture is there twice for a moment.
        await expect(banner).toHaveCount(1)
        await expect
          .poll(() => banner.evaluate((img: HTMLImageElement) => img.naturalWidth))
          .toBe(shape.width)

        const box = (await banner.boundingBox())!
        expect(box.width / box.height).toBeCloseTo(shape.width / shape.height, 1)
      })
    }
  }
}

test.describe('the page editor', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' })

  for (const shape of SHAPES) {
    test(`previews a ${shape.name} banner whole`, async ({ page }) => {
      await seedCookieConsent(page)
      await swapBanner(page, shape)
      await page.route('**/api/pages/originals', async (route) => {
        if (route.request().method() !== 'GET') return route.abort()
        const response = await route.fetch()
        const json = await response.json()
        await route.fulfill({
          response,
          json: {
            ...json,
            bannerImageUrl: 'https://assets.theartroom.gallery/e2e/pages/x/banner-e2e.png',
          },
        })
      })
      await page.goto('/admin/content/originals')

      const preview = page.getByRole('img', { name: 'Uploaded image' })
      await expect
        .poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBe(shape.width)
      // The picture may sit inside a larger box, but never be cut by it.
      await expect(preview).toHaveCSS('object-fit', 'contain')
    })
  }
})
