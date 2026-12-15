import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
} from '@playwright/test'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'

import prisma from '@/lib/prisma'
import {
  buildPackingKey,
  deletePrivateR2Key,
  getR2ObjectBuffer,
  r2ObjectExists,
  uploadPrivateToR2,
} from '@/lib/r2'

import { seedCookieConsent } from './consent-helpers'
import {
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin, signInWithCredentials } from './plain-admin-helpers'
import { publicBody } from './public-body'
import {
  approvedPiece,
  BUYER,
  deleteSales,
  PDF,
  pickup,
  PRICE,
  useSaleTerms,
} from './unique-sale-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * The packing of a sculpture, or of a work with glass or fragile parts (docs/unique-sales UQ8): its
 * artist says how it's packed, the super admin keeps the insurer's written approval, and without it
 * the piece isn't approved for sale nor sent by courier. Private to them and to the admins.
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

const PLAN = 'E2E two new boxes, foam on every side 73310'
const CARE = [
  'ready_to_hang',
  'hang_wire',
  'assembly_none',
  'indoor_only',
  'fragile_yes:The gilded edge',
  'matte',
  'framed:Oak',
  'glass',
  'signed_back',
  'condition_clean',
  'care:Dust with a dry soft brush only.',
]
const FRAGILE = { packingType: 'framed_glazed', displayCare: CARE, conditionNote: 'E2E as new' }
const NO_APPROVAL = {
  packingApprovalKey: null,
  packingApprovalFileName: null,
  packingApprovedAt: null,
}
const WAITING = {
  ...FRAGILE,
  uniqueReview: 'submitted',
  uniqueSubmittedAt: new Date(),
  uniqueApprovedAt: null,
}

let fx: GalleristFixture
let id: string
let slug: string
let artist: BrowserContext
let gallerist: BrowserContext
let visitor: BrowserContext
let other: BrowserContext
let owner: BrowserContext
let plainAdmin: Awaited<ReturnType<typeof signInAsPlainAdmin>>
let restoreTerms: () => Promise<void>

const stored = () =>
  prisma.artwork.findUniqueOrThrow({
    where: { id },
    select: {
      uniqueReview: true,
      packingPlan: true,
      packingType: true,
      packingPhotoKeys: true,
      packingApprovalKey: true,
      packingApprovalFileName: true,
      packingApprovedAt: true,
    },
  })
const dropFiles = async () => {
  const { packingPhotoKeys, packingApprovalKey } = await stored()
  for (const key of [...packingPhotoKeys, packingApprovalKey]) {
    if (key) await deletePrivateR2Key(key).catch(() => {})
  }
}
const photo = () =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: '#996633' } })
    .withExif({ IFD0: { Make: 'E2E Phone' }, IFD3: { GPSLatitude: '41/1 23/1 0/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()

/** The four photos every piece needs: only their labels count here. */
const addViews = () =>
  prisma.artworkMedia.createMany({
    data: ['front', 'back', 'detail', 'room'].map((role, order) => ({
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-${role}.jpg`,
      role,
      order,
    })),
  })

const PHOTOS = () => `/api/artworks/${id}/packing`
const APPROVAL = () => `/api/admin/unique-pieces/${id}/packing`
const add = async (api: APIRequestContext, buffer?: Buffer) =>
  api.post(PHOTOS(), {
    multipart: {
      file: { name: 'box.jpg', mimeType: 'image/jpeg', buffer: buffer ?? (await photo()) },
    },
  })
const save = (api: APIRequestContext, unique: Record<string, unknown>) =>
  api.put(`/api/artworks/${id}`, { data: { title: 'E2E Packed', unique } })
const read = async (api: APIRequestContext) => {
  const text = await (await api.get(`/api/artworks/${id}`)).text()
  const { uniquePiece } = JSON.parse(text) as {
    uniquePiece: {
      packing: { plan: string | null; photos: string[]; approvedAt: string | null }
    }
  }
  return { text, packing: uniquePiece.packing }
}
/** The fingerprints in the page the super admin opened: of the whole piece, and of its packing. */
const seen = async (what: 'seen' | 'packingSeen') => {
  const html = await (await owner.request.get(`/admin/unique-pieces/${id}`)).text()
  return new RegExp(`\\b${what}\\\\?":\\\\?"([0-9a-f]{64})`).exec(html)?.[1] ?? ''
}
const uploadApproval = async (
  api: APIRequestContext,
  { file = PDF, seenAs }: { file?: Buffer; seenAs?: string } = {},
) =>
  api.post(APPROVAL(), {
    multipart: {
      seen: seenAs ?? (await seen('packingSeen')),
      file: { name: 'E2E insurer yes.pdf', mimeType: 'application/pdf', buffer: file },
    },
  })
const approve = async () =>
  owner.request.post(`/api/admin/unique-pieces/${id}/decision`, {
    data: { decision: 'approve', seen: await seen('seen') },
  })
const sell = (deliveryMethod: string) =>
  owner.request.post('/api/admin/unique-pieces/sales', {
    data: {
      artworkId: id,
      buyer: BUYER,
      priceCents: PRICE,
      shippingCents: null,
      deliveryMethod,
      paymentMethod: 'bank_transfer',
    },
  })
const says = async (res: APIResponse) => ({
  status: res.status(),
  error: ((await res.json()) as { error?: string }).error,
})

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  restoreTerms = await useSaleTerms()
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  const signInAs = async (userId: string) => {
    const password = `Artist-${fx.tag}-9!`
    const { email } = await prisma.user.update({
      where: { id: userId },
      data: {
        password: await bcrypt.hash(password, 10),
        published: true,
        pickupAddress: pickup('PT'),
        pickupAddressUpdatedAt: new Date(),
      },
      select: { email: true },
    })
    return signInWithCredentials(browser, baseURL, { email: email as string, password })
  }
  await approvedPiece(id, WAITING)
  slug = (await prisma.artwork.findUniqueOrThrow({ where: { id }, select: { slug: true } })).slug
  await addViews()
  artist = await signInAs(fx.managedId)
  other = await signInAs(fx.outsideId)
  gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
  visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  plainAdmin = await signInAsPlainAdmin(browser, baseURL)
  // The session globalSetup saved.
  owner = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
  const terms = await artist.request.post('/api/unique-terms', { data: { artistId: fx.managedId } })
  expect(terms.ok()).toBe(true)
})

test.afterAll(async () => {
  await restoreTerms?.()
  if (id) {
    await deleteSales([id])
    await dropFiles()
  }
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  for (const context of [plainAdmin, gallerist, artist, other, visitor]) await context?.close()
  await teardownGalleristFixture(fx)
})

// ── What the artist gives ─────────────────────────────────────────────────

test('the artist, their gallerist and the super admin add photos of the packing; nobody else', async () => {
  for (const [who, api, status] of [
    ['a visitor', visitor.request, 401],
    ['another artist', other.request, 403],
    ['another admin', plainAdmin.request, 403],
  ] as const) {
    expect((await add(api)).status(), who).toBe(status)
    expect((await api.get(`${PHOTOS()}?photo=x`)).status(), who).toBe(status)
    expect((await api.delete(`${PHOTOS()}?photo=x`)).status(), who).toBe(status)
  }
  expect((await stored()).packingPhotoKeys).toEqual([])

  for (const api of [artist.request, gallerist.request, owner.request]) {
    await prisma.editLock.deleteMany({ where: { recordId: id } })
    const res = await add(api)
    expect(res.status(), await res.text()).toBe(200)
  }
  expect((await stored()).packingPhotoKeys).toHaveLength(3)
})

test('a photo is private and says nothing of where it was taken', async () => {
  const [key] = (await stored()).packingPhotoKeys
  const kept = await sharp(await getR2ObjectBuffer(key)).metadata()
  expect(kept).toMatchObject({ format: 'jpeg', width: 40, height: 60 })
  expect(kept.exif).toBeUndefined()

  const { text, packing } = await read(artist.request)
  expect(packing.photos).toHaveLength(3)
  expect(text).not.toContain(key)
  const opened = await artist.request.get(`${PHOTOS()}?photo=${packing.photos[0]}`)
  expect(opened.status()).toBe(200)
  expect(opened.headers()).toMatchObject({ 'content-type': 'image/jpeg' })
  expect(opened.headers()['cache-control']).toContain('private')
  expect((await artist.request.get(`${PHOTOS()}?photo=nothing`)).status()).toBe(404)
})

test('only pictures, six at most, and one can be taken off', async () => {
  expect(await says(await add(artist.request, PDF))).toEqual({
    status: 400,
    error: 'That photo couldn’t be read. Use a JPG, PNG or WebP.',
  })
  for (let n = 4; n <= 6; n++) expect((await add(artist.request)).status()).toBe(200)
  expect(await says(await add(artist.request))).toEqual({
    status: 400,
    error: 'Up to 6 photos of the packing. Remove one to add another.',
  })

  const { packingPhotoKeys: before } = await stored()
  const { packing } = await read(artist.request)
  for (const photoId of packing.photos.slice(1)) {
    const res = await artist.request.delete(`${PHOTOS()}?photo=${photoId}`)
    expect(res.status()).toBe(200)
  }
  expect((await stored()).packingPhotoKeys).toEqual([before[0]])
  expect(await r2ObjectExists(before[0])).toBe(true)
  expect(await r2ObjectExists(before[1])).toBe(false)
})

test('its description is saved with the artwork, up to a length', async () => {
  expect((await save(artist.request, { packingPlan: 'x'.repeat(1001) })).status()).toBe(400)
  expect((await save(artist.request, { packingPlan: `  ${PLAN} ` })).status()).toBe(200)
  expect((await stored()).packingPlan).toBe(PLAN)
  expect((await read(gallerist.request)).packing.plan).toBe(PLAN)
})

test('it isn’t sent for approval before its packing is described and photographed', async () => {
  const { packingPhotoKeys } = await stored()
  const submit = async () => says(await artist.request.post(`/api/artworks/${id}/submit-original`))
  const draft = (data: Record<string, unknown>) =>
    prisma.artwork.update({
      where: { id },
      data: { uniqueReview: 'draft', ...data },
      select: { id: true },
    })

  await draft({ packingPlan: null })
  expect(await submit()).toEqual({
    status: 400,
    error: 'Not sent yet. Still to do: How it’s packed: describe it.',
  })
  await draft({ packingPlan: PLAN, packingPhotoKeys: [] })
  expect((await submit()).error).toContain('How it’s packed: add a photo')
  await draft({ packingPhotoKeys })
  expect((await submit()).status).toBe(200)
})

// ── The insurer's approval ────────────────────────────────────────────────

test('the super admin doesn’t approve the piece before the insurer approves its packing', async () => {
  expect(await says(await approve())).toEqual({
    status: 409,
    error: 'Upload the insurer’s approval of its packing first.',
  })
  expect((await stored()).uniqueReview).toBe('submitted')
})

test('only the super admin adds the insurer’s approval, of what they read', async () => {
  for (const [who, api, status] of [
    ['a visitor', visitor.request, 401],
    ['the artist', artist.request, 403],
    ['the gallerist', gallerist.request, 403],
    ['another admin', plainAdmin.request, 403],
  ] as const) {
    expect((await uploadApproval(api)).status(), who).toBe(status)
    expect((await api.delete(APPROVAL())).status(), who).toBe(status)
  }
  expect((await uploadApproval(owner.request, { file: Buffer.from('hello') })).status()).toBe(400)

  const opened = await seen('packingSeen')
  expect((await save(artist.request, { packingPlan: `${PLAN}, changed` })).status()).toBe(200)
  expect(await says(await uploadApproval(owner.request, { seenAs: opened }))).toEqual({
    status: 409,
    error: 'Its packing changed since you opened this page. Reload it and read it again.',
  })
  expect((await stored()).packingApprovedAt).toBeNull()

  expect((await save(artist.request, { packingPlan: PLAN })).status()).toBe(200)
  const res = await uploadApproval(owner.request)
  expect(res.status(), await res.text()).toBe(200)
  const after = await stored()
  expect(after.packingApprovedAt).not.toBeNull()
  expect(after.packingApprovalFileName).toBe('E2E insurer yes.pdf')
  expect(await r2ObjectExists(after.packingApprovalKey as string)).toBe(true)
})

test('the approval is the admins’ to open; the artist learns only that there is one', async () => {
  const { packingApprovalKey } = await stored()
  for (const api of [artist.request, gallerist.request]) {
    const { text, packing } = await read(api)
    expect(packing.approvedAt).not.toBeNull()
    expect(text).not.toContain('E2E insurer yes')
    expect(text).not.toContain(packingApprovalKey as string)
    expect((await api.get(`${APPROVAL()}?approval=1`)).status()).toBe(403)
  }
  for (const api of [owner.request, plainAdmin.request]) {
    const file = await api.get(`${APPROVAL()}?approval=1`)
    expect(file.status()).toBe(200)
    expect((await file.body()).equals(PDF)).toBe(true)
    const [photoId] = (await read(owner.request)).packing.photos
    expect((await api.get(`${APPROVAL()}?photo=${photoId}`)).status()).toBe(200)
  }
})

test('once approved, the packing stays as the insurer approved it', async () => {
  const before = await stored()
  const [photoId] = (await read(artist.request)).packing.photos
  for (const api of [artist.request, gallerist.request, owner.request]) {
    await prisma.editLock.deleteMany({ where: { recordId: id } })
    expect((await save(api, { packingPlan: 'Another way' })).status()).toBe(409)
    expect((await save(api, { packingType: 'framed' })).status()).toBe(409)
    expect((await add(api)).status()).toBe(409)
    expect((await api.delete(`${PHOTOS()}?photo=${photoId}`)).status()).toBe(409)
    // The editor sends both with every save, changed or not.
    const same = { packingPlan: PLAN, packingType: 'framed_glazed' }
    expect((await save(api, same)).status()).toBe(200)
  }
  expect(await stored()).toEqual(before)
})

test('with it, the piece is approved; nothing of its packing is public', async () => {
  const res = await approve()
  expect(res.status(), await res.text()).toBe(200)
  const { packingPhotoKeys, packingApprovalKey } = await stored()
  for (const path of [
    `/artworks/${slug}`,
    `/artworks/${slug}/original`,
    `/api/artworks/by-slug/${slug}`,
  ]) {
    const body = await publicBody(visitor.request, path)
    for (const secret of [PLAN, 'E2E insurer yes', packingPhotoKeys[0], packingApprovalKey ?? '']) {
      expect(body, `${path} ${secret}`).not.toContain(secret)
    }
  }
})

// ── A sale ────────────────────────────────────────────────────────────────

test('without the insurer’s approval no courier sale starts; with one it does, and it stays', async () => {
  // A sale copies the piece's photos, and these have no file.
  await prisma.artworkMedia.deleteMany({ where: { artworkId: id } })
  const kept = await stored()
  const { packingApprovalKey, packingApprovalFileName, packingApprovedAt } = kept
  const approval = { packingApprovalKey, packingApprovalFileName, packingApprovedAt }

  await approvedPiece(id, { ...FRAGILE, ...NO_APPROVAL })
  expect(await says(await sell('courier'))).toEqual({
    status: 409,
    error:
      'Our insurer hasn’t approved this piece’s packing. Add its approval on the piece’s page, or choose another delivery.',
  })
  expect((await sell('collect')).status()).toBe(200)

  // A piece that needs none is sold without it.
  await approvedPiece(id, NO_APPROVAL)
  expect((await sell('courier')).status()).toBe(200)

  await approvedPiece(id, { ...FRAGILE, ...approval })
  expect((await sell('courier')).status()).toBe(200)
  expect(await says(await owner.request.delete(APPROVAL()))).toEqual({
    status: 409,
    error: 'This piece has a sale that relies on this approval.',
  })
  expect((await stored()).packingApprovedAt).toEqual(packingApprovedAt)
})

test('the super admin takes the approval off, and its packing can change again', async () => {
  await deleteSales([id])
  await prisma.artwork.update({
    where: { id },
    data: { originalStatus: 'available' },
    select: { id: true },
  })
  const { packingApprovalKey } = await stored()
  expect((await owner.request.delete(APPROVAL())).status()).toBe(200)
  expect(await stored()).toMatchObject({
    packingPlan: PLAN,
    ...NO_APPROVAL,
  })
  expect(await r2ObjectExists(packingApprovalKey as string)).toBe(false)
  expect((await save(artist.request, { packingPlan: `${PLAN}, again` })).status()).toBe(200)

  const log = await prisma.auditEvent.findMany({
    where: { recordId: id, action: { startsWith: 'original.packing' } },
    orderBy: { createdAt: 'asc' },
    select: { action: true, actorId: true },
  })
  expect(log.map(({ action }) => action)).toEqual([
    'original.packing-approve',
    'original.packing-remove',
  ])
})

// ── On the pages ──────────────────────────────────────────────────────────

test('from the pages: the artist describes the packing, the super admin adds the approval', async () => {
  await dropFiles()
  await addViews()
  await prisma.artwork.update({
    where: { id },
    data: {
      ...WAITING,
      uniqueReview: 'draft',
      displayCare: CARE.map((entry) =>
        entry.startsWith('fragile') ? 'fragile_none' : entry === 'glass' ? 'acrylic' : entry,
      ),
      packingPlan: null,
      packingPhotoKeys: [],
    },
    select: { id: true },
  })
  await prisma.editLock.deleteMany({ where: { recordId: id } })

  const page = await artist.newPage()
  await seedCookieConsent(page)
  await page.goto(`/dashboard/artworks/${id}/edit`)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await expect(section).toBeVisible()
  await page.waitForLoadState('networkidle')
  // Asked only once an answer makes it needed.
  await expect(section.getByLabel('How do you pack it?')).toHaveCount(0)
  await section.getByRole('button', { name: 'Glass', exact: true }).click()
  await expect(section.getByRole('link', { name: 'How it’s packed: describe it' })).toBeVisible()
  await section.getByLabel('How do you pack it?').fill(PLAN)
  await expect(section.getByRole('link', { name: 'How it’s packed: add a photo' })).toBeVisible()
  await page
    .locator('#unique-packing-photos')
    .setInputFiles({ name: 'box.jpg', mimeType: 'image/jpeg', buffer: await photo() })
  await expect(section.getByRole('img', { name: 'Packing, photo 1' })).toBeVisible()
  await section.getByRole('button', { name: 'Send for approval' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Send for approval', exact: true })
    .click()
  await expect(section.getByText('Waiting for approval')).toBeVisible({ timeout: 20_000 })

  const review = await owner.newPage()
  await seedCookieConsent(review)
  await review.goto(`/admin/unique-pieces/${id}`)
  const panel = review.getByRole('region', { name: 'Packing' })
  await expect(panel.getByText(PLAN)).toBeVisible()
  await expect(panel.getByRole('img', { name: 'Packing, photo 1' })).toBeVisible()
  const approveButton = review.getByRole('button', { name: 'Approve…' })
  await expect(approveButton).toBeDisabled()
  await review
    .locator('#packing-approval')
    .setInputFiles({ name: 'E2E yes.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(panel.getByRole('link', { name: 'E2E yes.pdf' })).toBeVisible()
  await expect(approveButton).toBeEnabled()

  await page.reload()
  await expect(section.getByText(/Approved by our insurer/)).toBeVisible()
  await expect(section.getByLabel('How do you pack it?')).toHaveCount(0)
  await page.close()
  await review.close()
})

test('deleting an artwork deletes its packing files', async () => {
  // Another artist's, deleted by them: the log keeps nothing of it under the owner's name.
  const keys = ['jpg', 'pdf'].map((ext) => buildPackingKey(fx.outsideArtworkId, ext))
  for (const key of keys) await uploadPrivateToR2(key, PDF, 'application/pdf')
  await prisma.artwork.update({
    where: { id: fx.outsideArtworkId },
    data: { packingPhotoKeys: [keys[0]], packingApprovalKey: keys[1] },
    select: { id: true },
  })
  for (const key of keys) expect(await r2ObjectExists(key)).toBe(true)
  const res = await other.request.delete(`/api/artworks/${fx.outsideArtworkId}`)
  expect(res.status(), await res.text()).toBe(200)
  for (const key of keys) expect(await r2ObjectExists(key)).toBe(false)
})
