import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import prisma from '@/lib/prisma'
import { inquiryRoute } from '@/lib/uniqueSales/inquiryRoute'
import { salePath } from '@/lib/uniqueSales/saleView'

import {
  adminApi,
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin } from './plain-admin-helpers'
import {
  approvedPiece,
  artistSaysYes,
  BANK,
  BUYER,
  CITY,
  PDF,
  pickup,
  STREET,
  useSaleTerms,
} from './unique-sale-helpers'

/**
 * Admin › Sales of originals on screen (docs/unique-sales UQ10–UQ13): one sale started from its
 * inquiry and taken to the artist's payout with the buttons, the list and its tabs, Inquiries, Pricing
 * and Payouts; then what another admin sees. The rules themselves: unique-sales.spec.ts.
 */

test.describe.configure({ mode: 'serial' })
test.use({ storageState: 'e2e/.auth/admin.json' })

const CUT = 20

let fx: GalleristFixture
let artworkId: string
let title: string
let inquiryId: string
let plainAdmin: Awaited<ReturnType<typeof signInAsPlainAdmin>>
let context: BrowserContext
let page: Page
let restoreTerms: () => Promise<void>

const theSale = () =>
  prisma.uniqueSale.findFirstOrThrow({
    where: { artworkId },
    select: { id: true, ref: true, status: true },
  })
/** One term and its value, in a panel's list. */
const fact = (on: Page, panel: string, term: string) =>
  on
    .getByRole('region', { name: panel })
    .locator('dl > div')
    .filter({ has: on.locator('dt', { hasText: new RegExp(`^${term}$`) }) })
    .locator('dd')
/** Presses the way on, reads the question, and says yes. */
async function goOn(button: string, question: RegExp, confirm: string) {
  await page.getByRole('button', { name: button, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(question)
  await dialog.getByRole('button', { name: confirm, exact: true }).click()
  await expect(dialog).toHaveCount(0)
}
const addFile = (kind: string, name: string) =>
  page
    .locator(`#sale-file-${kind}`)
    .setInputFiles({ name, mimeType: 'application/pdf', buffer: PDF })

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  restoreTerms = await useSaleTerms()
  fx = await setupGalleristFixture()
  artworkId = fx.managedArtworkId
  await approvedPiece(artworkId)
  title = (
    await prisma.artwork.findUniqueOrThrow({ where: { id: artworkId }, select: { title: true } })
  ).title as string
  await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      galleristOriginalsCutPct: CUT,
      pickupAddress: pickup('PT'),
      pickupAddressUpdatedAt: new Date(),
    },
    select: { id: true },
  })
  inquiryId = (
    await prisma.inquiry.create({
      data: {
        artworkId,
        name: BUYER.name,
        email: BUYER.email,
        phone: BUYER.phone,
        message: 'E2E could you send it to Berlin?',
        about: 'original',
        artworkStatusAtInquiry: 'available',
        deliveryCountry: 'DE',
        deliveryCity: BUYER.address.city,
        company: 'E2E Weber GmbH',
        vatNumber: 'DE123456789',
        neededBy: new Date('2027-03-01T00:00:00Z'),
      },
      select: { id: true },
    })
  ).id
  plainAdmin = await signInAsPlainAdmin(browser, baseURL)
  context = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
  page = await context.newPage()
})

test.afterAll(async ({ browser }, testInfo) => {
  await restoreTerms?.()
  const owner = await adminApi(
    browser,
    testInfo.project.use.baseURL ?? 'http://localhost:3001',
  ).catch(() => null)
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await plainAdmin?.close()
  await context?.close()
  await teardownGalleristFixture(fx)
})

test('where an inquiry goes: the route our insurer covers, and why not', () => {
  expect(inquiryRoute('PT', 'DE')).toEqual({
    covered: true,
    text: 'From Portugal to Germany: covered by our insurer.',
  })
  expect(inquiryRoute('PT', 'PT').covered).toBe(true)
  expect(inquiryRoute('CH', 'CH')).toEqual({
    covered: false,
    text: 'From Switzerland to Switzerland: not covered. From Switzerland, our insurer covers only shipments to another country.',
  })
  expect(inquiryRoute('CH', 'DE').covered).toBe(true)
  expect(inquiryRoute('BR', 'DE')).toEqual({
    covered: false,
    text: 'From Brazil to Germany: not covered. Our insurer doesn’t cover shipments from Brazil.',
  })
  expect(inquiryRoute(null, 'DE')).toEqual({
    covered: false,
    text: 'The route can’t be checked: the piece has no pickup address yet.',
  })
})

test('an inquiry starts a sale with its buyer and its piece filled in', async () => {
  await page.goto('/admin/inquiries')
  const inquiry = page.getByRole('listitem').filter({ hasText: title })
  await expect(inquiry).toContainText('E2E could you send it to Berlin?')
  // Where it goes, and whether the route is covered, at a glance.
  await expect(inquiry).toContainText(`To ${BUYER.address.city}, Germany`)
  await expect(inquiry).toContainText('E2E Weber GmbH · VAT DE123456789 · Needed by March 1, 2027')
  await expect(inquiry).toContainText('From Portugal to Germany: covered by our insurer.')
  // The pickup address is the artist's: its street never shows here.
  await expect(inquiry).not.toContainText(STREET)
  await inquiry.getByRole('link', { name: /^Start a sale/ }).click()

  await expect(page.getByLabel('Original', { exact: true })).toHaveValue(artworkId)
  await expect(page.getByLabel('Price agreed, in euros')).toHaveValue(/^1,?450/)
  await expect(page.getByLabel('Full name')).toHaveValue(BUYER.name)
  await expect(page.getByLabel('Email')).toHaveValue(BUYER.email)
  await expect(page.getByLabel('Country')).toHaveValue('DE')
  await expect(page.getByLabel(/^City/)).toHaveValue(BUYER.address.city)

  // Silent until asked, then it says what is missing.
  await page.getByLabel(/^Street and number/).fill(BUYER.address.line1)
  await page.getByLabel(/^City/).fill('')
  await page.getByRole('button', { name: 'Start the sale' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/the city and the country/)
  await page.getByLabel(/^Postal code/).fill(BUYER.address.postalCode)
  await page.getByLabel(/^City/).fill(BUYER.address.city)
  await page.getByLabel(/^Shipping charged/).fill('43.50')
  await page.getByRole('button', { name: 'Start the sale' }).click()

  await expect(page.getByRole('heading', { level: 1, name: /^UP-\d{4}$/ })).toBeVisible()
  const sale = await theSale()
  expect(page.url()).toContain(salePath(sale.id))
  // Its artist confirms first (UQ18): no offer until they say yes.
  await expect(page.getByRole('main')).toContainText('Artist confirms')
  await expect(page.getByRole('main')).toContainText('They get one reminder after 24 hours.')
  await expect(page.getByRole('button', { name: 'Ask again…' })).toBeVisible()
  await artistSaysYes(page.request, sale.id)
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Awaiting payment')
})

test('its money: what the buyer pays, and what everybody earns', async () => {
  const money = (term: string) => fact(page, 'Money', term)
  await expect(money('Piece')).toHaveText(/1,450/)
  await expect(money('Shipping charged')).toContainText('43.50')
  await expect(money('VAT')).toHaveText('[TO CONFIRM]')
  await expect(money('Buyer pays, before VAT')).toContainText('1,493.50')
  await expect(money('Artist earns')).toContainText('1,087.50')
  await expect(money('Gallery commission')).toContainText('362.50')
  await expect(money('Insurance, paid by the gallery')).toContainText('14.50')
  await expect(money('Gallerist cut, today’s rate')).toContainText('72.50')
  // 362.50 − 14.50 − 72.50
  await expect(money('Gallery keeps')).toContainText('275.50')
})

test('how to pay: the bank details with the sale’s reference, and marked as paid by hand', async () => {
  const { id, ref } = await theSale()
  const payment = page.getByRole('region', { name: 'Payment' })
  await expect(payment).toContainText('GB82 WEST 1234 5698 7654 32')
  await expect(payment).toContainText(ref)

  await goOn('Mark as paid…', /1,493\.50/, 'Mark as paid')
  await expect(page.getByRole('main')).toContainText('The piece is sold.')
  const piece = await prisma.artwork.findUniqueOrThrow({
    where: { id: artworkId },
    select: { originalStatus: true },
  })
  expect(piece.originalStatus).toBe('sold')
  expect((await theSale()).status).toBe('paid')
  expect((await theSale()).id).toBe(id)
})

test('it isn’t ready for pickup without its insurance, nor shipped without its invoice', async () => {
  await goOn('Start packing…', /packs it/, 'Start packing')
  const ready = page.getByRole('button', { name: 'Ready for pickup…' })
  await expect(ready).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Packing' })).toContainText('Not packed yet')
  // The artist packs it on their sale page: unique-sale-studio.spec.ts.
  await prisma.uniqueSale.update({
    where: { id: (await theSale()).id },
    data: { packedAt: new Date() },
    select: { id: true },
  })
  await page.reload()
  await expect(page.getByRole('region', { name: 'Packing' })).toContainText('Packed by the artist')
  await expect(ready).toBeDisabled()
  await page.getByLabel(/^Secursus reference/).fill('SEC-E2E-1')
  await page.getByRole('button', { name: 'Save the reference' }).click()
  await expect(ready).toBeEnabled()
  await goOn('Ready for pickup…', /SEC-E2E-1/, 'Ready for pickup')

  const shipped = page.getByRole('button', { name: 'Mark as shipped…' })
  await expect(shipped).toBeDisabled()
  await page.getByLabel(/^Courier/).fill('E2E Courier')
  await page.getByLabel('Tracking number').fill('E2E123')
  await page.getByRole('button', { name: 'Save the tracking' }).click()
  // Saved before the next change: two at once, and the second is told the sale changed.
  await expect(page.getByText('The tracking is saved.')).toBeVisible()
  await expect(shipped).toBeDisabled()
  await addFile('buyer_invoice', 'E2E invoice.pdf')
  await expect(page.getByRole('link', { name: 'E2E invoice.pdf' })).toBeVisible()
  await expect(shipped).toBeEnabled()
  await goOn('Mark as shipped…', /E2E123/, 'Mark as shipped')
})

test('the artist is paid after the return window, with their invoice', async () => {
  await goOn('Mark as delivered…', /within 14 days/, 'Mark as delivered')
  const share = page.getByRole('region', { name: 'Artist’s share' })
  const byHand = share.getByRole('button', { name: 'Mark as paid by hand…' })
  await expect(byHand).toBeDisabled()
  await addFile('artist_invoice', 'E2E artist invoice.pdf')
  await expect(page.getByRole('link', { name: 'E2E artist invoice.pdf' })).toBeVisible()
  // Its invoice is in, but the buyer can still return it.
  await expect(byHand).toBeDisabled()

  const { id } = await theSale()
  await prisma.uniqueSale.update({
    where: { id },
    data: { returnsUntil: new Date(Date.now() - 1000) },
    select: { id: true },
  })
  await page.goto('/admin/payouts')
  await page.getByRole('link', { name: 'Open Unique pieces' }).click()
  await page.getByRole('row').filter({ hasText: title }).getByRole('link', { name: /^UP-/ }).click()
  await byHand.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('How you paid').fill('SEPA')
  await dialog.getByRole('button', { name: 'Mark as paid', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('main')).toContainText('Done: the artist is paid.')

  await page.goto('/admin/payouts')
  const row = page.getByRole('row').filter({ hasText: title })
  await expect(row).toContainText('· original')
  await expect(row).toContainText('1,087.50')
  await expect(row.getByRole('link', { name: /UP-/ })).toHaveAttribute('href', salePath(id))
})

test('the list: each sale in its tab, and a search looks in every stage', async () => {
  await page.goto('/admin/unique-pieces?tab=done')
  const row = page.getByRole('row').filter({ hasText: title })
  await expect(row).toHaveCount(1)
  await page.getByRole('tab', { name: /^All open/ }).click()
  await expect(page).toHaveURL(/tab=open/)
  await expect(row).toHaveCount(0)
  await page.getByLabel('Search sales').fill(BUYER.email)
  await expect(row).toHaveCount(1)
})

test('an inquiry with a sale is handled, and links to it', async () => {
  await page.goto('/admin/inquiries')
  const inquiry = page.getByRole('listitem').filter({ hasText: title })
  await expect(inquiry).toHaveCount(0)
  await page.getByRole('tab', { name: /^Handled/ }).click()
  await expect(inquiry.getByRole('link', { name: /^UP-/ })).toBeVisible()
  await inquiry.getByRole('button', { name: /^Not handled yet/ }).click()
  await expect(inquiry).toHaveCount(0)
  expect(
    (await prisma.inquiry.findUniqueOrThrow({ where: { id: inquiryId } })).handledAt,
  ).toBeNull()
})

test('Pricing has the insurance and the bank details: the super admin’s to change', async () => {
  await page.goto('/admin/pricing')
  const card = page.getByRole('region', { name: 'Selling an original' })
  await expect(card.getByLabel('IBAN')).toHaveValue('GB82 WEST 1234 5698 7654 32')
  await card.getByLabel('IBAN').fill('GB82 WEST 1234 5698 7654 33')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByRole('alert')).toContainText('IBAN')
  // The same account typed without spaces: saved, and nothing for the audit log to keep.
  await card.getByLabel('IBAN').fill(BANK.iban)
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('Saved.')
  await expect(card.getByLabel('IBAN')).toHaveValue('GB82 WEST 1234 5698 7654 32')

  const html = await (await plainAdmin.request.get('/admin/pricing')).text()
  expect(html).not.toContain(BANK.iban)
  expect(html).not.toContain(BANK.accountName)
  await plainAdmin.page.goto('/admin/pricing')
  const read = plainAdmin.page.getByRole('region', { name: 'Selling an original' })
  await expect(read).toContainText('Only the super admin can change these.')
  await expect(read).toContainText('1%')
  await expect(read.getByRole('textbox')).toHaveCount(0)
})

test('another admin reads it all and changes nothing', async () => {
  const { id } = await theSale()
  await prisma.uniqueSale.update({
    where: { id },
    data: { status: 'packing', artistPaidAt: null },
    select: { id: true },
  })
  const other = plainAdmin.page
  await other.goto(salePath(id))
  const main = other.getByRole('main')
  await expect(main).toContainText(BUYER.name)
  await expect(main).not.toContainText(CITY)
  await expect(main.getByRole('button')).toHaveCount(0)
  await expect(main.getByRole('textbox')).toHaveCount(0)
  await other.goto('/admin/unique-pieces?tab=open')
  await expect(other.getByRole('row').filter({ hasText: title })).toHaveCount(1)
  await expect(other.getByRole('link', { name: 'Start a sale' })).toHaveCount(0)
  const form = await plainAdmin.request.get('/admin/unique-pieces/sales/new')
  expect(await form.text()).not.toContain('Price agreed')
  await other.goto('/admin/inquiries')
  const inquiry = other.getByRole('listitem').filter({ hasText: title })
  await expect(inquiry.getByRole('button', { name: /^Mark as handled/ })).toBeVisible()
})

test('the super admin deletes an inquiry for good, and the log never says who asked', async () => {
  const asker = {
    name: 'E2E Forget Me',
    email: `e2e-forget-${fx.tag}@example.com`,
    phone: '+34 600 111 222',
    message: 'E2E please delete what I sent',
  }
  const { id } = await prisma.inquiry.create({
    data: { artworkId, ...asker },
    select: { id: true },
  })

  // Another admin neither sees it nor can do it.
  expect((await plainAdmin.request.delete(`/api/admin/inquiries/${id}`)).status()).toBe(403)
  await plainAdmin.page.goto('/admin/inquiries')
  const seen = plainAdmin.page.getByRole('listitem').filter({ hasText: asker.name })
  await expect(seen).toHaveCount(1)
  await expect(seen.getByRole('button', { name: /^Delete/ })).toHaveCount(0)

  await page.goto('/admin/inquiries')
  const row = page.getByRole('listitem').filter({ hasText: asker.name })
  await row.getByRole('button', { name: /^Delete/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Delete this inquiry?')
  await expect(dialog).toContainText(asker.name)
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row).toHaveCount(0)

  expect(await prisma.inquiry.findUnique({ where: { id } })).toBeNull()
  const logged = await prisma.auditEvent.findFirstOrThrow({
    where: { action: 'inquiry.delete', recordId: artworkId },
    orderBy: { createdAt: 'desc' },
  })
  expect(logged.actorRole).toBe('admin')
  expect(logged.recordLabel).toBe(title)
  for (const value of Object.values(asker)) expect(JSON.stringify(logged)).not.toContain(value)
  // Gone: once more is a 404, not a second line in the log.
  expect((await context.request.delete(`/api/admin/inquiries/${id}`)).status()).toBe(404)
  expect(
    await prisma.auditEvent.count({ where: { action: 'inquiry.delete', recordId: artworkId } }),
  ).toBe(1)
})
