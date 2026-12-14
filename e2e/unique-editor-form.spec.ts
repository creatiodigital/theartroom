import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import {
  setupGalleristFixture,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInWithCredentials } from './plain-admin-helpers'

/**
 * Sell as unique piece, its form (owner, 2026-12-14). Photos and video: each box says what it is
 * for and takes a file dropped on it, which gets the box's label. The piece: what is mandatory says
 * so, and nothing is asked that isn't needed. Storage is answered in the browser: no file leaves it.
 */

test.describe.configure({ mode: 'default' })

type Sent = { contentType?: string; role?: string | null }

let fx: GalleristFixture
let id: string
let artist: BrowserContext

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: { password: await bcrypt.hash(password, 10) },
    select: { email: true },
  })
  await prisma.artwork.update({
    where: { id },
    data: { uniqueEnabled: true, uniqueReview: 'draft', artworkType: 'image' },
    select: { id: true },
  })
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
})

test.beforeEach(async () => {
  await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
  await prisma.editLock.deleteMany({ where: { recordId: id } })
})

test.afterAll(async () => {
  await artist?.close()
  await teardownGalleristFixture(fx)
})

/** The editor, with storage played by the browser: what was stored comes back on the next load. */
async function openEditor() {
  const page = await artist.newPage()
  await seedCookieConsent(page)
  const sent: Sent[] = []
  const stored: Record<string, unknown>[] = []
  await page.route('**/e2e-storage/**', (route) => route.fulfill({ status: 200 }))
  await page.route('**/api/artwork-media**', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: { media: stored } })
    const body = request.postDataJSON()
    if (body.type === 'request-upload') {
      sent.push({ contentType: body.contentType })
      return route.fulfill({
        json: { presignedUrl: new URL('/e2e-storage/file', page.url()).href, key: 'e2e' },
      })
    }
    sent[sent.length - 1].role = body.role
    const kind = sent[sent.length - 1].contentType?.startsWith('video/') ? 'video' : 'image'
    // As the server does: an artist's file with no label is a detail.
    const item = { id: `m${stored.length}`, kind, role: body.role ?? 'detail', url: '/e2e.jpg' }
    stored.push({ width: null, height: null, caption: null, ...item })
    return route.fulfill({ json: item })
  })
  await page.goto(`/dashboard/artworks/${id}/edit`)
  const row = page.locator('#unique-step-photos')
  await expect(box(row, SIGNATURE)).toBeVisible()
  await page.waitForLoadState('networkidle')
  return { page, row, sent }
}

const box = (row: Locator, label: string) =>
  row.getByRole('button', { name: new RegExp(`^${label}.*(Required|Recommended)`) })

const filesOf = (page: Page, files: { name: string; type: string }[]) =>
  page.evaluateHandle((list) => {
    const data = new DataTransfer()
    for (const { name, type } of list) data.items.add(new File(['e2e'], name, { type }))
    return data
  }, files)

async function drop(page: Page, target: Locator, ...files: { name: string; type: string }[]) {
  const dataTransfer = await filesOf(page, files)
  await target.dispatchEvent('dragover', { dataTransfer })
  await target.dispatchEvent('drop', { dataTransfer })
}

/** Not the artist's own signature, which is uploaded in Profile (owner, 2026-12-14). */
const SIGNATURE = 'Signature on the artwork'
const PHOTO = { name: 'signed.jpg', type: 'image/jpeg' }
const VIDEO = { name: 'turn.mp4', type: 'video/mp4' }

test('a photo dropped on a box gets that box’s label', async () => {
  const { page, row, sent } = await openEditor()
  for (const [label, what] of [
    ['Front', 'The whole work'],
    ['Back', 'The whole back'],
    ['Detail', 'A close-up of the surface'],
    ['In a room', 'Or beside a person, to show its size'],
    [SIGNATURE, 'A close-up of where you signed it'],
    ['Video', 'A short look at the piece'],
  ]) {
    await expect(box(row, label)).toContainText(what)
    await expect(box(row, label)).toContainText('or drop it here')
  }

  await drop(page, box(row, SIGNATURE), PHOTO)
  await expect(box(row, SIGNATURE)).toHaveCount(0)
  // Polled: a box also loses its name while its file is being sent ("Uploading…").
  await expect.poll(() => sent).toEqual([{ contentType: 'image/jpeg', role: 'signature' }])
  // The next box takes a file once this one is stored.
  await expect(box(row, 'In a room')).toBeEnabled()

  await drop(page, box(row, 'In a room'), PHOTO)
  await expect(box(row, 'In a room')).toHaveCount(0)
  await expect.poll(() => sent[1]).toEqual({ contentType: 'image/jpeg', role: 'room' })
  await page.close()
})

test('only the box under the file is marked', async () => {
  const { page, row } = await openEditor()
  const border = (label: string) =>
    box(row, label).evaluate((el) => getComputedStyle(el).backgroundColor)
  const plain = await border(SIGNATURE)
  const dataTransfer = await filesOf(page, [PHOTO])
  await box(row, SIGNATURE).dispatchEvent('dragover', { dataTransfer })
  await expect.poll(() => border(SIGNATURE)).not.toBe(plain)
  expect(await border('Back')).toBe(plain)
  await box(row, SIGNATURE).dispatchEvent('dragleave', { dataTransfer })
  await expect.poll(() => border(SIGNATURE)).toBe(plain)
  await page.close()
})

test('a photo box takes no video, and the Video box no photo', async () => {
  const { page, row, sent } = await openEditor()
  await drop(page, box(row, 'Front'), VIDEO)
  await expect(row.getByRole('alert')).toContainText('turn.mp4')
  await expect(row.getByRole('alert')).toContainText('JPG, PNG or WebP')
  await drop(page, box(row, 'Video'), PHOTO)
  await expect(row.getByRole('alert')).toContainText('signed.jpg')
  await expect(row.getByRole('alert')).toContainText('MP4 or WebM')
  expect(sent).toEqual([])
  await page.close()
})

test('a file let go beside the boxes does not open in the tab', async () => {
  const { page } = await openEditor()
  const opens = await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['e2e'], 'signed.jpg', { type: 'image/jpeg' }))
    return ['dragover', 'drop'].map((type) =>
      document.body.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      ),
    )
  })
  // false: the browser's own answer (open the file) was stopped.
  expect(opens).toEqual([false, false])
  await page.close()
})

test('a video is not the detail photo', async () => {
  const { page, row } = await openEditor()
  await drop(page, box(row, 'Video'), VIDEO)
  await expect(box(row, 'Video')).toHaveCount(0)
  await expect(box(row, 'Detail')).toBeVisible()
  await page.close()

  // Nor for the server, which is who lets a piece be sent.
  await prisma.artworkMedia.create({
    data: { artworkId: id, kind: 'video', url: 'https://example.invalid/a.mp4', role: 'detail' },
  })
  const artwork = await (await artist.request.get(`/api/artworks/${id}`)).json()
  expect((artwork as { uniquePiece: { views: string[] } }).uniquePiece.views).not.toContain(
    'detail',
  )
})

test('height, width, depth and weight say they are required until they are filled in', async () => {
  const { page } = await openEditor()
  const piece = page.locator('#unique-step-piece')
  for (const [label, value] of [
    ['Height in cm', '80'],
    ['Width in cm', '60'],
    ['Depth in cm', '3.5'],
    ['Weight in kg', '2.4'],
  ]) {
    const input = piece.getByLabel(label)
    await expect(input).toHaveAttribute('required', '')
    // The box with the field's own label.
    const field = input.locator('xpath=ancestor::div[.//label][1]')
    await expect(field.getByText('Required')).toBeVisible()
    await input.fill(value)
    await expect(field.getByText('Required')).toHaveCount(0)
  }
  // One size: the frame is in it, if there is one.
  await expect(piece.getByText(/size with its frame|framed height/i)).toHaveCount(0)
  await expect(piece.getByText('with its frame, if it has one')).toBeVisible()
  await page.close()
})

test('an artist types sizes in inches if they prefer; what is kept is cm', async () => {
  const { page } = await openEditor()
  const units = page.getByRole('group', { name: 'Units for sizes' })
  await expect(units.getByRole('button', { name: 'cm' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Height in cm').fill('50')

  await units.getByRole('button', { name: 'in', exact: true }).click()
  await expect(page.getByLabel('Height in inches')).toHaveValue('19.7')
  await page.getByLabel('Height in inches').fill('24')
  await page.getByLabel('Width in inches').fill('23 5/8')
  await page.getByLabel('Depth in inches').fill('1.4')
  await expect(page.getByLabel('Width in inches')).toHaveValue('23.6')
  await expect(page.getByLabel('Weight in kg')).toBeVisible()

  // What is kept, not a second rounding of what is shown.
  await units.getByRole('button', { name: 'cm' }).click()
  await expect(page.getByLabel('Height in cm')).toHaveValue('61')
  await expect(page.getByLabel('Width in cm')).toHaveValue('60')
  await units.getByRole('button', { name: 'in', exact: true }).click()

  const sent = page.waitForRequest(
    (request) => request.method() === 'PUT' && request.url().includes(`/api/artworks/${id}`),
  )
  await page.getByRole('button', { name: 'Save changes' }).first().click()
  expect((await sent).postDataJSON()).toMatchObject({
    heightCm: '61',
    widthCm: '60',
    depthCm: '3.6',
  })
  await page.waitForURL(/\/dashboard\/artworks$/)
  await page.close()

  // Remembered here, and only here: the sizes this browser shows on the public pages stay in cm.
  const again = (await openEditor()).page
  await expect(again.getByLabel('Height in inches')).toHaveValue('24')
  expect(await again.evaluate(() => localStorage.getItem('tar.units'))).toBeNull()
  await again
    .getByRole('group', { name: 'Units for sizes' })
    .getByRole('button', { name: 'cm' })
    .click()
  await again.close()
})

test('the sizes of a limited edition are typed in inches too', async () => {
  await prisma.artwork.update({
    where: { id },
    data: {
      printEnabled: true,
      editionType: 'limited',
      originalWidth: 9000,
      originalHeight: 6000,
      imageUrl: '/e2e.jpg',
    },
    select: { id: true },
  })
  const { page } = await openEditor()
  await page
    .getByRole('group', { name: 'Units for sizes' })
    .getByRole('button', { name: 'in', exact: true })
    .click()
  await page.getByRole('button', { name: 'Add variant' }).click()
  await expect(page.getByText('Print size (in)')).toBeVisible()

  await page.getByRole('button', { name: 'Fixed sheet' }).click()
  await page.getByLabel('Sheet height (in)').fill('19.7')
  await page.getByLabel('Sheet width (in)').fill('27.6')
  await page.getByLabel('Border (in)').fill('2')
  await expect(page.getByText('kept in whole cm')).toBeVisible()
  await expect(page.getByText(/^Sheet 19\.7 × 27\.6 in/)).toBeVisible()
  // What is sent to the lab stays in cm.
  await page.getByText('Print lab setup').click()
  await expect(page.locator('pre')).toContainText('70')

  await page
    .getByRole('group', { name: 'Units for sizes' })
    .getByRole('button', { name: 'cm' })
    .click()
  await expect(page.getByLabel('Sheet height (cm)')).toHaveValue('50')
  await expect(page.getByLabel('Sheet width (cm)')).toHaveValue('70.1')
  await expect(page.getByLabel('Border (cm)')).toHaveValue('5')
  await page.close()
})
