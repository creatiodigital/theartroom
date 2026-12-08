import { test, expect } from '@playwright/test'

import { validateAndPriceItem } from '@/lib/checkout/validateAndPriceItem'
import { getArtworkSizes } from '@/lib/editions/artworkSizes'
import { minimumPriceForOpen } from '@/lib/editions/minimumPrice'
import { findConfigRestrictionClash } from '@/lib/print-providers'
import {
  TPS_PAPERS,
  buildPrintspaceCatalog,
  getPrintLongEdgeBounds,
} from '@/lib/print-providers/printspace'
import {
  getFixedPrintSize,
  smallestLongCm,
  withFixedLongCm,
} from '@/lib/print-providers/printspace/fixedSize'
import { openEditionFromConfig } from '@/lib/print-providers/printspace/fromConfig'
import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import { setupOpenFixture, teardownOpenFixture } from './edition-helpers'
import { TEST_GALLERY_RATE, TEST_GALLERY_RATES } from './gallery-commission-helpers'

/**
 * AR-198: an open edition sold in ONE size, chosen by the artist
 * (docs/superpowers/specs/2026-12-08-open-edition-fixed-size-design.md).
 *
 * The rules as pure functions, then one pass through the real pages on a throwaway artwork (dev DB).
 * No WebGL: the editor, the artwork page and the configurator are plain DOM.
 */

// 3:4 portrait, 300 DPI up to 80 × 60 cm and past it.
const PORTRAIT = { width: 7500, height: 10000 }
const LANDSCAPE = { width: 10000, height: 7500 }

test.describe('the fixed size', () => {
  test('is the long side the artist chose, the other from the aspect ratio', () => {
    expect(getFixedPrintSize({ fixedLongCm: 40 }, PORTRAIT)).toEqual({ widthCm: 30, heightCm: 40 })
    expect(getFixedPrintSize({ fixedLongCm: 40 }, LANDSCAPE)).toEqual({ widthCm: 40, heightCm: 30 })
  })

  test('gives back the exact short side the artist typed, whatever the proportions', () => {
    for (const width of [5001, 6183, 7071, 7500, 8889, 9990, 10000]) {
      const meta = { width, height: 10000 }
      const aspect = width / 10000
      for (let short = 22; short <= 40; short += 0.1) {
        const typed = Number(short.toFixed(1))
        const long = Number((typed / aspect).toFixed(1))
        expect(getFixedPrintSize({ fixedLongCm: long }, meta)?.widthCm).toBe(typed)
      }
    }
  })

  test('none set, or not a usable value: the standard range', () => {
    for (const options of [
      null,
      undefined,
      {},
      { allowed: { paper: ['x'] } },
      { fixedLongCm: 0 },
      { fixedLongCm: -5 },
      { fixedLongCm: '40' },
      { fixedLongCm: NaN },
    ]) {
      expect(getFixedPrintSize(options, PORTRAIT)).toBeNull()
    }
  })

  test('a file that cannot print it gets the nearest size it can, never a soft print', () => {
    const small = { width: 3750, height: 5003 } // 42.36 cm on the long side at 300 DPI
    const max = getPrintLongEdgeBounds(small)!.maxLongCm
    const size = getFixedPrintSize({ fixedLongCm: 80 }, small)!
    expect(size.heightCm).toBe(42.3)
    expect(size.heightCm).toBeLessThanOrEqual(max)

    // Too small: up to the smallest, 20 cm on the short side.
    expect(getFixedPrintSize({ fixedLongCm: 12 }, PORTRAIT)).toEqual({
      widthCm: 20,
      heightCm: 26.7,
    })
    expect(smallestLongCm(getPrintLongEdgeBounds(PORTRAIT)!)).toBe(26.7)
  })

  test('turning it on or off keeps the other restrictions', () => {
    const papers = { allowed: { paper: ['a'] } }
    expect(withFixedLongCm(papers, 40)).toEqual({ ...papers, fixedLongCm: 40 })
    expect(withFixedLongCm({ ...papers, fixedLongCm: 40 }, null)).toEqual(papers)
    expect(withFixedLongCm({ fixedLongCm: 40 }, null)).toBeNull()
  })
})

test.describe('what buyers see and pay', () => {
  const artwork = { printPriceCents: 20000, originalWidth: 7500, originalHeight: 10000 }
  const printOptions = { fixedLongCm: 60 }

  test('the artwork page says that size, not the range', () => {
    const row = { editionType: 'open', originalWidth: 7500, originalHeight: 10000, variants: [] }
    expect(getArtworkSizes({ ...row, printOptions })).toEqual({
      kind: 'fixed',
      sizes: [{ widthCm: 45, heightCm: 60 }],
    })
    expect(getArtworkSizes({ ...row, printOptions: null })?.kind).toBe('range')
    // A limited edition never reads it.
    expect(getArtworkSizes({ ...row, editionType: 'limited', printOptions })?.kind).toBe('range')
  })

  test('the From price is for that size', () => {
    const fixed = minimumPriceForOpen({ ...artwork, printOptions }, TEST_GALLERY_RATE)!
    const range = minimumPriceForOpen({ ...artwork, printOptions: null }, TEST_GALLERY_RATE)!
    expect([fixed.widthCm, fixed.heightCm]).toEqual([45, 60])
    expect(fixed.cents).toBeGreaterThan(range.cents)
  })

  test('checkout accepts that size only, with any border, and any size once it is off', () => {
    const catalog = buildPrintspaceCatalog({ imageWidthPx: 7500, imageHeightPx: 10000 })
    const at = (widthCm: number, heightCm: number, border = 0) => ({
      ...openEditionFromConfig({ widthCm, heightCm }),
      borders: { border: { allCm: border } },
    })
    const clash = (config: ReturnType<typeof at>, options: typeof printOptions | null) =>
      findConfigRestrictionClash(catalog, config, options, PORTRAIT)

    expect(clash(at(45, 60), printOptions)).toBeNull()
    expect(clash(at(45, 60, 5), printOptions)).toBeNull()
    expect(clash(at(30, 40), printOptions)).toEqual({
      dimensionId: 'size',
      dimensionLabel: 'Print size',
    })
    // A cart line with no size at all would be priced at a default one.
    expect(clash({ ...at(45, 60), customSize: undefined } as never, printOptions)).not.toBeNull()
    expect(clash(at(30, 40), null)).toBeNull()
  })
})

test.describe('from the artist to the buyer', () => {
  test.use({ storageState: 'e2e/.auth/artist.json' })

  test('ticked in the editor, shown as one size, enforced at checkout, then unticked', async ({
    page,
  }) => {
    const open = await setupOpenFixture()
    const where = { id: open.artworkId }
    // 4:3, and a paper already vetoed: the two must not overwrite each other.
    const allowed = { paper: TPS_PAPERS.slice(1).map((paper) => paper.id) }
    await prisma.artwork.update({
      where,
      data: { originalWidth: 10000, originalHeight: 7500, printOptions: { allowed } },
    })
    const saved = async () =>
      (await prisma.artwork.findUniqueOrThrow({ where, select: { printOptions: true } }))
        .printOptions
    const save = async () => {
      await page.getByRole('button', { name: /^Save changes$/ }).click()
      await page.waitForURL('**/dashboard/artworks', { timeout: 15000 })
    }
    const buy = async (widthCm: number, heightCm: number) =>
      validateAndPriceItem({
        artworkSlug: open.slug,
        providerId: 'printspace',
        config: {
          ...openEditionFromConfig({ widthCm, heightCm }),
          values: {
            printType: TPS_PAPERS[1].printType,
            paper: TPS_PAPERS[1].id,
            format: 'print-only',
          },
        },
        countryCode: 'ES',
        galleryRates: TEST_GALLERY_RATES,
      })

    try {
      await seedCookieConsent(page)

      // The artist: ticks it, types the HEIGHT, the width follows.
      await page.goto(`/dashboard/artworks/${open.artworkId}/edit`)
      const oneSize = page.getByLabel('Sell in one size only')
      await expect(oneSize).not.toBeChecked()
      await oneSize.check()
      await page.getByLabel('Custom print height in centimeters').fill('45')
      await expect(page.getByLabel('Custom print width in centimeters')).toHaveValue('60.0')
      await save()
      expect(await saved()).toEqual({ allowed, fixedLongCm: 60 })

      // The artwork page: that size, no range.
      await page.goto(`/artworks/${open.slug}`)
      await expect(page.getByText('45.0 × 60.0 cm', { exact: true })).toBeVisible()
      await expect(page.getByText('or any size in between.')).toHaveCount(0)
      const from = await page
        .getByText(/^From €/)
        .first()
        .innerText()

      // The configurator, even with another size in the URL (a cart line's Edit): that size, no
      // fields or slider for it; the border stays the buyer's.
      await page.goto(`/artworks/${open.slug}/print?customSize=40x30`)
      const step = page.getByRole('button', { name: /Print size/ })
      await expect(step).toContainText('45.0 × 60.0 cm')
      await step.click()
      await expect(page.getByText('The artist offers this work in one size.')).toBeVisible()
      await expect(page.getByLabel('Custom print height in centimeters')).toHaveCount(0)
      await expect(page.getByRole('slider', { name: 'Print size' })).toHaveCount(0)
      await expect(page.getByRole('slider', { name: 'Paper border' })).toBeVisible()

      // It opens at the artwork page's From price.
      await page.goto(`/artworks/${open.slug}/print`)
      const price = from.replace(/^From\s*/, '')
      await expect(page.getByText(price).first()).toBeVisible()

      // Checkout: that size only.
      expect((await buy(60, 45)).ok).toBe(true)
      const refused = await buy(40, 30)
      expect(refused.ok ? '' : refused.error).toContain('The print size you chose')

      // Unticked: the range is back, the vetoed paper is still vetoed.
      await page.goto(`/dashboard/artworks/${open.artworkId}/edit`)
      await expect(oneSize).toBeChecked()
      await expect(page.getByLabel('Custom print height in centimeters')).toHaveValue('45.0')
      await oneSize.uncheck()
      await save()
      expect(await saved()).toEqual({ allowed })
      await page.goto(`/artworks/${open.slug}`)
      await expect(page.getByText('or any size in between.')).toBeVisible()
      expect((await buy(40, 30)).ok).toBe(true)
    } finally {
      await teardownOpenFixture(open)
    }
  })
})
