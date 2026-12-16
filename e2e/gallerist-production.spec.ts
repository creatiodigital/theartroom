import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from '@playwright/test'

import prisma from '@/lib/prisma'
import { getPrivateR2ObjectSize } from '@/lib/r2'

import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * docs/gallerists G4, at the API: the production stage. A gallerist (as her artist) uploads a raw
 * 3D scan of an Object: it goes to the private bucket, its facts are read by the server, it is
 * never in the room, and no one but the admin downloads it (logged first). The light is baked by
 * whoever prepares the exhibition, in draft; marked ready, by the admin only (owner, 2026-12-04).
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

let fx: GalleristFixture
let gallerist: APIRequestContext
let admin: APIRequestContext
let baseURL: string
let objectId: string
let outsideObjectId: string
const closers: (() => Promise<void>)[] = []

/** The smallest real .glb: one triangle, its JSON and its binary chunk. */
function tinyGlb(): Buffer {
  const bin = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer)
  const gltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [1, 1, 0],
      },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  }
  const raw = Buffer.from(JSON.stringify(gltf))
  const json = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 0x20)])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8)
  const chunk = (length: number, type: number) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(length, 0)
    head.writeUInt32LE(type, 4)
    return head
  }
  return Buffer.concat([
    header,
    chunk(json.length, 0x4e4f534a),
    json,
    chunk(bin.length, 0x004e4942),
    bin,
  ])
}

const GLB = tinyGlb()
const FILE_NAME = 'e2e-scan.glb'

const rawModel = (api: APIRequestContext, artworkId: string, data: Record<string, unknown>) =>
  api.post(`/api/artworks/${artworkId}/raw-model`, { data })

/** request-upload → PUT straight to the bucket → complete; the complete reply. */
async function uploadScan(api: APIRequestContext, artworkId: string, bytes: Buffer) {
  const started = await rawModel(api, artworkId, {
    type: 'request-upload',
    fileName: FILE_NAME,
    fileSize: bytes.length,
  })
  expect(started.status()).toBe(200)
  const { presignedUrl, key } = (await started.json()) as { presignedUrl: string; key: string }
  const put = await fetch(presignedUrl, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'Content-Type': 'model/gltf-binary' },
  })
  expect(put.status).toBe(200)
  const completed = await rawModel(api, artworkId, { type: 'complete', key, fileName: FILE_NAME })
  return { key, completed }
}

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const object = (userId: string, slug: string) =>
    prisma.artwork.create({
      data: { userId, artworkType: 'object', name: 'Bowl', title: 'E2E Bowl', slug },
      select: { id: true },
    })
  objectId = (await object(fx.managedId, `e2e-bowl-${fx.tag}`)).id
  outsideObjectId = (await object(fx.outsideId, `e2e-bowl-out-${fx.tag}`)).id
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  const asAdmin = await adminApi(browser, baseURL)
  gallerist = asGallerist.request
  admin = asAdmin.request
  closers.push(asGallerist.close, asAdmin.close)
})

test.afterAll(async () => {
  // Guarded: when sign-in failed in beforeAll there is no context, and the fixtures must still go.
  if (gallerist) await stopViewingAs(gallerist).catch(() => {})
  for (const close of closers) await close()
  await teardownGalleristFixture(fx)
})

test('as her artist she uploads a raw scan: kept privately, read by the server, never in the room', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)

  const { key, completed } = await uploadScan(gallerist, objectId, GLB)
  expect(completed.status()).toBe(200)
  const { scan } = (await completed.json()) as {
    scan: { fileName: string; sizeBytes: number; triangles: number; uploadedByName: string }
  }
  expect(scan).toMatchObject({
    fileName: FILE_NAME,
    sizeBytes: GLB.length,
    triangles: 1,
    uploadedByName: `E2E Gallerist ${fx.tag}`,
  })
  expect(key).toContain(`/raw-models/${objectId}/`)

  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: objectId },
    select: { rawModelKey: true, modelStatus: true, modelUrl: true },
  })
  expect(row).toEqual({ rawModelKey: key, modelStatus: 'none', modelUrl: null })

  // The editor's read shows the scan, never where it is.
  const editor = (await (await gallerist.get(`/api/artworks/${objectId}`)).json()) as Record<
    string,
    unknown
  >
  expect(editor.rawModelFileName).toBe(FILE_NAME)
  expect(editor).not.toHaveProperty('rawModelKey')

  // A visitor's read: no file name, no uploader, no key.
  await prisma.user.update({ where: { id: fx.managedId }, data: { published: true } })
  const visitor = await playwrightRequest.newContext({ baseURL })
  try {
    const list = await visitor.get(`/api/artworks?userId=${fx.managedId}&artworkType=object`)
    expect(list.status()).toBe(200)
    const bowl = ((await list.json()) as Record<string, unknown>[]).find((a) => a.id === objectId)
    expect(bowl).toBeDefined()
    expect(bowl).not.toHaveProperty('rawModelFileName')
    expect(bowl).not.toHaveProperty('rawModelUploadedByName')
    expect(bowl).not.toHaveProperty('rawModelKey')
    // The Object's page has no model to show, and nothing of the scan.
    const page = await visitor.get(`/api/artworks/by-slug/e2e-bowl-${fx.tag}/object`)
    expect(page.status()).toBe(200)
    const shown = ((await page.json()) as { artwork: Record<string, unknown> }).artwork
    expect(shown.model).toBeNull()
    expect(shown).not.toHaveProperty('rawModelFileName')
  } finally {
    await visitor.dispose()
    await prisma.user.update({ where: { id: fx.managedId }, data: { published: false } })
  }

  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'object.raw-upload', recordId: objectId },
  })
  expect(logged?.actorRole).toBe('gallerist')
  expect(logged?.asUserId).toBe(fx.managedId)
})

test('a file that isn’t a .glb is refused and not kept', async () => {
  const fake = Buffer.alloc(64, 0x41)
  const started = await rawModel(gallerist, objectId, {
    type: 'request-upload',
    fileName: FILE_NAME,
    fileSize: fake.length,
  })
  const { presignedUrl, key } = (await started.json()) as { presignedUrl: string; key: string }
  await fetch(presignedUrl, {
    method: 'PUT',
    body: new Uint8Array(fake),
    headers: { 'Content-Type': 'model/gltf-binary' },
  })
  const completed = await rawModel(gallerist, objectId, {
    type: 'complete',
    key,
    fileName: FILE_NAME,
  })
  expect(completed.status()).toBe(422)
  expect(await getPrivateR2ObjectSize(key)).toBeNull()
  // The good scan is still the one on record.
  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: objectId },
    select: { rawModelSizeBytes: true },
  })
  expect(row.rawModelSizeBytes).toBe(GLB.length)

  // Only a .glb, only within the size, only an Object.
  expect(
    (
      await rawModel(gallerist, objectId, {
        type: 'request-upload',
        fileName: 'scan.obj',
        fileSize: 10,
      })
    ).status(),
  ).toBe(400)
  expect(
    (
      await rawModel(gallerist, objectId, {
        type: 'request-upload',
        fileName: FILE_NAME,
        fileSize: 501 * 1024 * 1024,
      })
    ).status(),
  ).toBe(400)
  expect(
    (
      await rawModel(gallerist, fx.managedArtworkId, {
        type: 'request-upload',
        fileName: FILE_NAME,
        fileSize: 10,
      })
    ).status(),
  ).toBe(400)
})

test('she never downloads a raw scan, as her artist or as herself; never uploads for another artist', async () => {
  expect((await rawModel(gallerist, objectId, { type: 'download' })).status()).toBe(403)
  expect(
    (
      await rawModel(gallerist, outsideObjectId, {
        type: 'request-upload',
        fileName: FILE_NAME,
        fileSize: GLB.length,
      })
    ).status(),
  ).toBe(403)

  await stopViewingAs(gallerist)
  expect((await rawModel(gallerist, objectId, { type: 'download' })).status()).toBe(403)
  // As herself, her artist's Object isn't hers to upload to (she works on it as the artist).
  expect(
    (
      await rawModel(gallerist, objectId, {
        type: 'request-upload',
        fileName: FILE_NAME,
        fileSize: GLB.length,
      })
    ).status(),
  ).toBe(403)
})

test('the admin downloads it: logged before the link, a short link that works', async () => {
  const response = await rawModel(admin, objectId, { type: 'download' })
  expect(response.status()).toBe(200)
  const { url } = (await response.json()) as { url: string }
  expect(url).toContain('X-Amz-Expires=300')

  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'object.raw-download', recordId: objectId },
  })
  expect(logged?.actorRole).toBe('admin')
  expect((logged?.details as { fileName?: string } | null)?.fileName).toBe(FILE_NAME)

  const file = await fetch(url)
  expect(file.status).toBe(200)
  expect(file.headers.get('content-disposition')).toContain(FILE_NAME)
  expect((await file.arrayBuffer()).byteLength).toBe(GLB.length)

  // An Object without a scan has nothing to download.
  expect((await rawModel(admin, outsideObjectId, { type: 'download' })).status()).toBe(404)
})

test('light: whoever prepares it bakes in draft; marked ready, only the admin', async () => {
  const uploads = (api: APIRequestContext, exhibitionId: string) =>
    api.post(`/api/exhibitions/${exhibitionId}/bake/uploads`, {
      data: { files: ['wall-light.png'] },
    })
  const codeOf = async (response: Awaited<ReturnType<typeof uploads>>) =>
    ((await response.json().catch(() => ({}))) as { code?: string }).code
  const { url } = await prisma.exhibition.findUniqueOrThrow({
    where: { id: fx.managedExhibitionId },
    select: { url: true },
  })
  const editorRead = async (api: APIRequestContext) =>
    (await (await api.get(`/api/exhibitions/by-url/${url}?mode=edit`)).json()) as {
      bakeClosed?: string | null
      bakeFingerprint?: string
      user?: Record<string, unknown>
    }

  // As herself, the artist's room isn't hers to open: the same answer as a missing one.
  expect((await uploads(gallerist, fx.managedExhibitionId)).status()).toBe(404)

  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  try {
    // Draft: she starts a bake as her artist, and the editor gives her the room's fingerprint.
    const started = await uploads(gallerist, fx.managedExhibitionId)
    expect(started.status()).toBe(200)
    expect(((await started.json()) as { uploads: unknown[] }).uploads).toHaveLength(1)
    const draft = await editorRead(gallerist)
    expect(typeof draft.bakeFingerprint).toBe('string')
    expect(draft.bakeClosed).toBeNull()
    expect(draft.user).not.toHaveProperty('managedById')
    // Never another artist's.
    expect((await uploads(gallerist, fx.outsideExhibitionId)).status()).toBe(404)

    // Marked ready: closed for her, with the reason; the admin bakes at any stage.
    await prisma.exhibition.update({
      where: { id: fx.managedExhibitionId },
      data: { stage: 'ready' },
    })
    const closed = await uploads(gallerist, fx.managedExhibitionId)
    expect(closed.status()).toBe(409)
    expect(await codeOf(closed)).toBe('stage')
    expect(typeof (await editorRead(gallerist)).bakeClosed).toBe('string')
  } finally {
    await stopViewingAs(gallerist)
  }
  try {
    expect((await uploads(admin, fx.managedExhibitionId)).status()).toBe(200)
    expect((await editorRead(admin)).bakeClosed).toBeNull()
  } finally {
    await prisma.exhibition.update({
      where: { id: fx.managedExhibitionId },
      data: { stage: 'draft' },
    })
  }
})
