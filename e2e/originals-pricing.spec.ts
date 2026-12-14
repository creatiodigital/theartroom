import { expect, test, type APIRequestContext } from '@playwright/test'

import { getGalleryCommission, getOriginalsPricing } from '@/lib/settings'
import {
  isValidBuyNowCapCents,
  originalsSplit,
  parseBuyNowCap,
} from '@/lib/uniqueSales/originalsPricing'
import { detailsText } from '@/lib/gallerists/auditFormat'
import prisma from '@/lib/prisma'

import { signInAsPlainAdmin } from './plain-admin-helpers'

/**
 * Admin › Sales › Pricing, the Originals block (docs/unique-sales UQ2): the general commission on
 * originals, taken OUT of the piece's price (prints add theirs on top), and the Buy original cap. Only
 * the super admin changes them; another admin reads them. The owner's values are put back after.
 */

test.describe.configure({ mode: 'serial' })
// The super admin.
test.use({ storageState: 'e2e/.auth/admin.json' })

const COLUMNS = { originalsCommissionPct: true, originalsBuyNowCapCents: true } as const
let before: { originalsCommissionPct: number | null; originalsBuyNowCapCents: number } | null
const startedAt = new Date()
/** The page's save (a server action), as the super admin's browser sends it: replayed below. */
let saveAction: string

const replaySave = async (
  api: APIRequestContext,
  input: { commissionPct: number | null; buyNowCapCents: number },
) => {
  const response = await api.post('/admin/pricing', {
    headers: {
      accept: 'text/x-component',
      'content-type': 'text/plain;charset=UTF-8',
      'next-action': saveAction,
    },
    data: JSON.stringify([input]),
  })
  return response.text()
}

test.beforeAll(async () => {
  before = await prisma.siteSettings.findUnique({ where: { id: 1 }, select: COLUMNS })
})

test.afterAll(async () => {
  if (before) await prisma.siteSettings.update({ where: { id: 1 }, data: before })
  await prisma.auditEvent.deleteMany({
    where: { action: 'pricing.originals', createdAt: { gte: startedAt } },
  })
})

const setStored = (data: {
  originalsCommissionPct: number | null
  originalsBuyNowCapCents: number
}) =>
  prisma.siteSettings.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
    select: { id: true },
  })

test('the commission comes out of the price: commission and artist add up to what the buyer pays', () => {
  expect(originalsSplit(100_000, 40)).toEqual({ commissionCents: 40_000, artistCents: 60_000 })
  expect(originalsSplit(100_000, 0)).toEqual({ commissionCents: 0, artistCents: 100_000 })
  expect(originalsSplit(199_999, 37.5)).toEqual({ commissionCents: 75_000, artistCents: 124_999 })
  for (const price of [1, 99, 12_345, 199_999]) {
    const { commissionCents, artistCents } = originalsSplit(price, 33.3)
    expect(commissionCents + artistCents).toBe(price)
  }
})

test('the cap is a whole amount in euros, under €10,000', () => {
  expect(parseBuyNowCap('2000')).toBe(200_000)
  expect(parseBuyNowCap(' 2,000 ')).toBe(200_000)
  expect(parseBuyNowCap('2.000')).toBe(200_000)
  expect(parseBuyNowCap('9999')).toBe(999_900)
  for (const bad of ['', '0', '-5', '10000', '2000.50', '2,00', 'abc']) {
    expect(parseBuyNowCap(bad), bad).toBeNull()
  }
  expect(isValidBuyNowCapCents(200_050)).toBe(false)
})

test('the super admin sets both, after a confirm; prints keep their own commission', async ({
  page,
}) => {
  await setStored({ originalsCommissionPct: null, originalsBuyNowCapCents: 200_000 })
  const prints = await getGalleryCommission()

  await page.goto('/admin/pricing')
  await expect(page.getByText('added on top of the artist’s price')).toBeVisible()
  await expect(page.getByText('taken out of the piece’s price').first()).toBeVisible()

  const card = page.getByRole('region', { name: 'Originals' })
  await expect(card.getByText('Not set yet')).toBeVisible()
  await expect(card.getByLabel('Buy original cap')).toHaveValue('2000')

  // Refused on Save, not while typing.
  await card.getByLabel('General commission').fill('120')
  await expect(card.getByRole('alert')).toHaveCount(0)
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByRole('alert')).toBeVisible()

  await card.getByLabel('General commission').fill('37.5')
  await card.getByLabel('Buy original cap').fill('1850')
  await card.getByRole('button', { name: 'Save' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('€625')
  // Nothing is stored before the confirm.
  expect((await getOriginalsPricing()).commissionPct).toBeNull()
  const sent = page.waitForRequest((r) => r.postData()?.includes('buyNowCapCents') ?? false)
  await dialog.getByRole('button', { name: 'Change both' }).click()
  saveAction = (await sent).headers()['next-action']
  await expect(card.getByText('Saved.', { exact: true })).toBeVisible()

  expect(await getOriginalsPricing()).toEqual({
    commissionPct: 37.5,
    buyNowCapCents: 185_000,
    readFailed: false,
  })
  const after = await getGalleryCommission()
  expect([after.pct, after.limitedPct]).toEqual([prints.pct, prints.limitedPct])
  expect(after.changedAt).toEqual(prints.changedAt)

  const event = await prisma.auditEvent.findFirstOrThrow({
    where: { action: 'pricing.originals', createdAt: { gte: startedAt } },
    orderBy: { createdAt: 'desc' },
  })
  expect(detailsText(event)).toBe(
    'Commission on originals not set → 37.5% · Buy original cap €2,000 → €1,850',
  )

  await page.reload()
  await expect(card.getByLabel('General commission')).toHaveValue('37.5')
  await expect(card.getByText('Last changed')).toBeVisible()
})

test('another admin reads them and can’t change them', async ({ browser, baseURL }) => {
  await setStored({ originalsCommissionPct: 37.5, originalsBuyNowCapCents: 185_000 })
  const admin = await signInAsPlainAdmin(browser, baseURL ?? 'http://localhost:3001')
  try {
    await admin.page.goto('/admin/pricing')
    const card = admin.page.getByRole('region', { name: 'Originals' })
    await expect(card).toContainText('37.5%')
    await expect(card).toContainText('€1,850')
    await expect(card).toContainText('Only the super admin can change these.')
    await expect(card.getByRole('textbox')).toHaveCount(0)
    await expect(card.getByRole('button')).toHaveCount(0)
  } finally {
    await admin.close()
  }
})

test('the save itself refuses another admin and values the form never sends', async ({
  browser,
  baseURL,
  request,
}) => {
  const kept = { commissionPct: 37.5, buyNowCapCents: 185_000 }
  await setStored({ originalsCommissionPct: 37.5, originalsBuyNowCapCents: 185_000 })
  const admin = await signInAsPlainAdmin(browser, baseURL ?? 'http://localhost:3001')
  try {
    expect(
      await replaySave(admin.request, { commissionPct: 10, buyNowCapCents: 100_000 }),
    ).toContain('Only the super admin can change this.')
  } finally {
    await admin.close()
  }
  expect(await getOriginalsPricing()).toMatchObject(kept)

  for (const bad of [
    { commissionPct: 101, buyNowCapCents: 100_000 },
    { commissionPct: 10, buyNowCapCents: 1_000_000 },
    { commissionPct: 10, buyNowCapCents: 0 },
    // Once set, the commission can change but never go back to "not set".
    { commissionPct: null, buyNowCapCents: 100_000 },
  ]) {
    expect(await replaySave(request, bad), JSON.stringify(bad)).toContain('"ok":false')
  }
  expect(await getOriginalsPricing()).toMatchObject(kept)

  // The same request, from the super admin and with good values, does save.
  expect(await replaySave(request, { commissionPct: 10, buyNowCapCents: 100_000 })).toContain(
    '"ok":true',
  )
  expect(await getOriginalsPricing()).toMatchObject({
    commissionPct: 10,
    buyNowCapCents: 100_000,
  })
})
