import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from '@playwright/test'
import sharp from 'sharp'

import { withoutPosition } from '@/lib/artwork/withoutPosition'
import prisma from '@/lib/prisma'
import { getPrivateR2ObjectSize, getR2ObjectBuffer } from '@/lib/r2'

import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerists G5 (decision 7), at the API: one upload, the master kept private. As her artist,
 * the gallerist uploads the image: the master lands in the private bucket, the web image is made
 * from it, and nobody but the admin gets it, through a logged 5-minute link (on the artwork and
 * from an order). The artist's one-time upload link works without logging in, once, for 7 days,
 * and a new link cancels the previous one.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let gallerist: APIRequestContext
let admin: APIRequestContext
let visitor: APIRequestContext
let baseURL: string
const closers: (() => Promise<void>)[] = []

const masterPng = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 120, g: 140, b: 160 } } })
    .png()
    .toBuffer()

/** request-upload → PUT straight to the bucket → complete, through `route` (signed in or a link). */
async function uploadMaster(
  api: APIRequestContext,
  route: string,
  bytes: Buffer,
  extra: Record<string, unknown> = {},
  contentType = 'image/png',
) {
  const started = await api.post(route, {
    data: { type: 'request-upload', contentType, fileSize: bytes.length, ...extra },
  })
  expect(started.status()).toBe(200)
  const { presignedUrl, originalKey } = (await started.json()) as {
    presignedUrl: string
    originalKey: string
  }
  const put = await fetch(presignedUrl, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'Content-Type': contentType },
  })
  expect(put.status).toBe(200)
  const completed = await api.post(route, {
    data: { type: 'complete', originalKey, fileName: 'e2e-master.png', ...extra },
  })
  return { originalKey, completed }
}

const download = (api: APIRequestContext, artworkId: string, from?: 'order') =>
  api.post(`/api/artworks/${artworkId}/original`, { data: { type: 'download', from } })

const linkRoute = (url: string) => `/api/original-upload/${url.split('/').pop()}`

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  const asAdmin = await adminApi(browser, baseURL)
  gallerist = asGallerist.request
  admin = asAdmin.request
  visitor = await playwrightRequest.newContext({ baseURL })
  closers.push(asGallerist.close, asAdmin.close, () => visitor.dispose())
})

test.afterAll(async () => {
  // Guarded: when sign-in failed in beforeAll there is no context, and the fixtures must still go.
  if (gallerist) await stopViewingAs(gallerist).catch(() => {})
  for (const close of closers) await close()
  await teardownGalleristFixture(fx)
})

test('as her artist she uploads the image: the master goes private, the web image is made', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  const png = await masterPng(1400, 1000)

  const { originalKey, completed } = await uploadMaster(gallerist, '/api/upload/image', png, {
    artworkId: fx.managedArtworkId,
  })
  expect(completed.status()).toBe(200)
  const reply = (await completed.json()) as Record<string, unknown>
  expect(reply).toMatchObject({
    originalFileName: 'e2e-master.png',
    originalWidth: 1400,
    originalHeight: 1000,
    originalUploadedByName: `E2E Gallerist ${fx.tag}`,
    originalImageUrl: null,
  })
  expect(reply).not.toHaveProperty('originalKey')
  expect(originalKey).toContain(`/originals/${fx.managedArtworkId}/`)

  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: fx.managedArtworkId },
    select: { originalKey: true, originalImageUrl: true, imageUrl: true },
  })
  expect(row.originalKey).toBe(originalKey)
  // The one from before (the fixture's public-bucket address) is replaced, not kept.
  expect(row.originalImageUrl).toBeNull()
  expect(row.imageUrl).toMatch(/\.webp$/)
  expect(await getPrivateR2ObjectSize(originalKey)).toBe(png.length)

  // The editor's read: the card's facts, never where the master is.
  const editor = (await (
    await gallerist.get(`/api/artworks/${fx.managedArtworkId}`)
  ).json()) as Record<string, unknown>
  expect(editor.originalFileName).toBe('e2e-master.png')
  expect(editor.originalSizeBytes).toBe(png.length)
  expect(editor.hasOriginal).toBe(true)
  expect(editor).not.toHaveProperty('originalKey')
  expect(editor).not.toHaveProperty('originalImageUrl')
})

test('a master that says where it was taken loses only that on arrival', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  // As a phone writes it: 41°23'17"N 2°10'11"E, with a color profile and a resolution.
  const fromPhone = await sharp({
    create: {
      width: 900,
      height: 600,
      channels: 3,
      background: '#8a5a2b',
      noise: { type: 'gaussian', mean: 120, sigma: 40 },
    },
  })
    .withIccProfile('p3')
    .withMetadata({ density: 300 })
    .withExifMerge({
      IFD0: { Make: 'E2E Phone' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '41/1 23/1 4117/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '2/1 10/1 11/1',
      },
    })
    .jpeg({ quality: 95 })
    .toBuffer()
  expect(withoutPosition(fromPhone)).not.toBeNull()

  const { originalKey, completed } = await uploadMaster(
    gallerist,
    '/api/upload/image',
    fromPhone,
    { artworkId: fx.managedArtworkId },
    'image/jpeg',
  )
  expect(completed.status()).toBe(200)

  const stored = await getR2ObjectBuffer(originalKey)
  expect(withoutPosition(stored)).toBeNull()
  // Never saved again: the same size to the byte, picture, color profile and resolution.
  expect(stored.length).toBe(fromPhone.length)
  const looks = async (file: Buffer) => ({
    pixels: (await sharp(file).raw().toBuffer()).toString('base64'),
    ...(({ icc, density, width, height }) => ({
      icc: icc?.toString('base64'),
      density,
      width,
      height,
    }))(await sharp(file).metadata()),
  })
  expect(await looks(stored)).toEqual(await looks(fromPhone))
  expect(((await completed.json()) as { originalSizeBytes: number }).originalSizeBytes).toBe(
    fromPhone.length,
  )
})

test('she never downloads an original, as her artist or as herself; never uploads for another artist', async () => {
  expect((await download(gallerist, fx.managedArtworkId)).status()).toBe(403)
  expect(
    (
      await gallerist.post('/api/upload/image', {
        data: {
          type: 'request-upload',
          artworkId: fx.outsideArtworkId,
          contentType: 'image/png',
          fileSize: 10,
        },
      })
    ).status(),
  ).toBe(403)

  await stopViewingAs(gallerist)
  expect((await download(gallerist, fx.managedArtworkId)).status()).toBe(403)
  expect((await download(gallerist, fx.outsideArtworkId)).status()).toBe(403)
})

test('the admin downloads it: logged first, a 5-minute link, from the artwork or an order', async () => {
  const response = await download(admin, fx.managedArtworkId)
  expect(response.status()).toBe(200)
  const { url } = (await response.json()) as { url: string }
  expect(url).toContain('X-Amz-Expires=300')

  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'original.download', recordId: fx.managedArtworkId },
    orderBy: { createdAt: 'desc' },
  })
  expect(logged?.actorRole).toBe('admin')
  expect((logged?.details as { fileName?: string } | null)?.fileName).toBe('e2e-master.png')

  const file = await fetch(url)
  expect(file.status).toBe(200)
  expect(file.headers.get('content-disposition')).toContain('e2e-master.png')

  // The order page's Download original: the same, logged as from an order.
  expect((await download(admin, fx.managedArtworkId, 'order')).status()).toBe(200)
  const fromOrder = await prisma.auditEvent.findFirst({
    where: { action: 'original.download', recordId: fx.managedArtworkId },
    orderBy: { createdAt: 'desc' },
  })
  expect((fromOrder?.details as { via?: string } | null)?.via).toBe('order')

  // A master from before G5 (the other artist's, on an address outside R2 here): handed over the
  // same way, after the log.
  const legacy = await download(admin, fx.outsideArtworkId)
  expect(legacy.status()).toBe(200)
  expect(
    await prisma.auditEvent.count({
      where: { action: 'original.download', recordId: fx.outsideArtworkId },
    }),
  ).toBe(1)
})

test('the upload link: no login, once, until it expires; a new one cancels the old one', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  const makeLink = async () => {
    const made = await gallerist.post(`/api/artworks/${fx.managedArtworkId}/upload-link`, {
      data: { message: 'E2E: the full-size TIFF, please.' },
    })
    expect(made.status()).toBe(200)
    return ((await made.json()) as { url: string }).url
  }

  const first = await makeLink()
  const second = await makeLink()
  // The first one stopped working the moment the second was made.
  expect(
    (
      await visitor.post(linkRoute(first), {
        data: { type: 'request-upload', contentType: 'image/png', fileSize: 10 },
      })
    ).status(),
  ).toBe(410)

  const state = (await (
    await gallerist.get(`/api/artworks/${fx.managedArtworkId}/upload-link`)
  ).json()) as { link: { createdByName: string } | null }
  expect(state.link?.createdByName).toBe(`E2E Gallerist ${fx.tag}`)

  const page = await visitor.get(`/original-upload/${second.split('/').pop()}`)
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('Upload your original')

  // The artist, signed out, uploads through it.
  const png = await masterPng(1600, 1200)
  const { completed } = await uploadMaster(visitor, linkRoute(second), png)
  expect(completed.status()).toBe(200)
  expect(((await completed.json()) as { originalWidth: number }).originalWidth).toBe(1600)

  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: fx.managedArtworkId },
    select: { originalUploadedByName: true, originalWidth: true },
  })
  expect(row).toEqual({ originalUploadedByName: `E2E Managed ${fx.tag}`, originalWidth: 1600 })
  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'artwork.upload', recordId: fx.managedArtworkId, actorId: fx.managedId },
  })
  expect((logged?.details as { via?: string } | null)?.via).toBe('upload-link')

  // Used: it doesn't work anymore, and the page says so.
  expect(
    (
      await visitor.post(linkRoute(second), {
        data: { type: 'request-upload', contentType: 'image/png', fileSize: 10 },
      })
    ).status(),
  ).toBe(410)
  expect(await (await visitor.get(`/original-upload/${second.split('/').pop()}`)).text()).toContain(
    'doesn’t work anymore',
  )

  // An expired one too.
  const third = await makeLink()
  await prisma.originalUploadLink.updateMany({
    where: { artworkId: fx.managedArtworkId, usedAt: null, canceledAt: null },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  })
  expect(
    (
      await visitor.post(linkRoute(third), {
        data: { type: 'request-upload', contentType: 'image/png', fileSize: 10 },
      })
    ).status(),
  ).toBe(410)

  // Never for an artist she doesn't manage; never an unknown token.
  expect(
    (
      await gallerist.post(`/api/artworks/${fx.outsideArtworkId}/upload-link`, { data: {} })
    ).status(),
  ).toBe(404)
  expect(
    (
      await visitor.post(`/api/original-upload/${'x'.repeat(43)}`, {
        data: { type: 'request-upload', contentType: 'image/png', fileSize: 10 },
      })
    ).status(),
  ).toBe(410)
})

test('removing the image removes the private master', async () => {
  const { originalKey } = await prisma.artwork.findUniqueOrThrow({
    where: { id: fx.managedArtworkId },
    select: { originalKey: true },
  })
  expect(originalKey).toBeTruthy()
  expect((await gallerist.delete(`/api/artworks/${fx.managedArtworkId}/image`)).status()).toBe(200)
  expect(await getPrivateR2ObjectSize(originalKey!)).toBeNull()
  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: fx.managedArtworkId },
    select: { originalKey: true, originalFileName: true, originalWidth: true },
  })
  expect(row).toEqual({ originalKey: null, originalFileName: null, originalWidth: null })

  // Pixels on the row but no file (a copied artwork): nothing was received.
  await prisma.artwork.update({
    where: { id: fx.managedArtworkId },
    data: { originalWidth: 3639, originalHeight: 2426 },
  })
  const editor = await (await gallerist.get(`/api/artworks/${fx.managedArtworkId}`)).json()
  expect(editor.hasOriginal).toBe(false)
})
