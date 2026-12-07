import { expect, test, type APIRequestContext } from '@playwright/test'

import type { Prisma } from '@/generated/prisma'
import type { BakeRecord } from '@/lib/bake/bakeRecord'
import { loadBakeFingerprint } from '@/lib/bake/loadBakeFingerprint'
import prisma from '@/lib/prisma'

import {
  adminApi,
  makeExhibition,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * The flow at the API (owner, 2026-12-04; docs/superpowers/specs/
 * 2026-12-04-studio-bake-ready-to-publish-design.md): whoever prepares an exhibition (the artist,
 * or their gallerist as the artist) marks it ready to publish once its bake is of the room as it
 * is now and was opened to check it; marked ready it is locked for them, they can take it back, the
 * admin sends it back with a note or publishes it, and the publish ends the round at draft. Only
 * the admin publishes.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let gallerist: APIRequestContext
let admin: APIRequestContext
const closers: (() => Promise<void>)[] = []
let artistExhibitionId: string | null = null

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  const asAdmin = await adminApi(browser, baseURL)
  gallerist = asGallerist.request
  admin = asAdmin.request
  closers.push(asGallerist.close, asAdmin.close)
})

test.afterAll(async () => {
  if (gallerist) await stopViewingAs(gallerist).catch(() => {})
  for (const close of closers) await close()
  if (artistExhibitionId) {
    await prisma.exhibition.deleteMany({ where: { id: artistExhibitionId } }).catch(() => {})
  }
  await teardownGalleristFixture(fx)
})

const stageOf = async (id: string) =>
  (await prisma.exhibition.findUnique({ where: { id }, select: { stage: true } }))?.stage
const moveUrl = (id: string) => `/api/exhibitions/${id}/stage`
const move = (api: APIRequestContext, id: string, data: Record<string, unknown>) =>
  api.post(moveUrl(id), { data })
const codeOf = async (response: Awaited<ReturnType<typeof move>>) =>
  ((await response.json().catch(() => ({}))) as { code?: string }).code

/** A draft bake record (no maps: the gate reads its fingerprint and whether it was opened). */
const writeBake = (
  exhibitionId: string,
  fingerprint: string,
  reviewedAt: string | null,
  bakedBy: string,
) => {
  const bake: BakeRecord = {
    id: `e2e-${Date.now().toString(36)}`,
    fingerprint,
    bakerVersion: 1,
    unwrapHash: 'e2e',
    unwrapStats: [],
    maps: [],
    camera: { exposure: 1, whiteBalance: [1, 1, 1] },
    artLight: {},
    bakedAt: new Date().toISOString(),
    bakedBy,
    ms: 1,
    reviewedAt,
  }
  return prisma.exhibition.update({
    where: { id: exhibitionId },
    data: { bake: bake as unknown as Prisma.InputJsonValue },
  })
}

test('as their artist, the gallerist marks it ready only with a checked bake of the room as it is', async () => {
  const id = fx.managedExhibitionId
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  try {
    // A baked space (Paris): no bake, a bake of another room, an unopened bake: all refused.
    const none = await move(gallerist, id, { move: 'mark-ready' })
    expect(none.status()).toBe(409)
    expect(await codeOf(none)).toBe('BAKE_REQUIRED')

    await writeBake(id, 'not-this-room', new Date().toISOString(), fx.galleristId)
    expect(await codeOf(await move(gallerist, id, { move: 'mark-ready' }))).toBe('BAKE_STALE')

    const fingerprint = await loadBakeFingerprint(id)
    await writeBake(id, fingerprint, null, fx.galleristId)
    expect(await codeOf(await move(gallerist, id, { move: 'mark-ready' }))).toBe('BAKE_UNREVIEWED')
    expect(await stageOf(id)).toBe('draft')

    await writeBake(id, fingerprint, new Date().toISOString(), fx.galleristId)
    const res = await move(gallerist, id, {
      move: 'mark-ready',
      note: 'The night sounds start quietly on purpose.',
    })
    expect(res.status()).toBe(200)
    expect(await stageOf(id)).toBe('ready')
    const event = await prisma.exhibitionStageEvent.findFirst({
      where: { exhibitionId: id, kind: 'mark-ready' },
    })
    expect(event).toMatchObject({ byId: fx.galleristId, byRole: 'gallerist', stage: 'ready' })
    expect(event?.note).toBe('The night sounds start quietly on purpose.')

    // Not twice, and never someone else's.
    expect((await move(gallerist, id, { move: 'mark-ready' })).status()).toBe(409)
    expect((await move(gallerist, fx.outsideExhibitionId, { move: 'mark-ready' })).status()).toBe(
      404,
    )
  } finally {
    await stopViewingAs(gallerist)
  }
})

test('marked ready, it is locked for them, as themselves and as the artist', async () => {
  const id = fx.managedExhibitionId
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  try {
    expect(
      (await gallerist.put(`/api/exhibitions/${id}`, { data: { mainTitle: 'x' } })).status(),
    ).toBe(409)
    expect(
      (await gallerist.post(`/api/exhibitions/${id}/sections`, { data: { title: 'x' } })).status(),
    ).toBe(409)
    expect(
      (
        await gallerist.post(`/api/exhibitions/${id}/guides`, {
          data: { wallId: 'w0', orientation: 'vertical', position: 1 },
        })
      ).status(),
    ).toBe(409)
    expect(
      (
        await gallerist.post('/api/exhibition-artworks', {
          data: { exhibitionId: id, positions: [] },
        })
      ).status(),
    ).toBe(409)
    // Nor through the artwork editor's exhibition picker.
    expect(
      (
        await gallerist.put(`/api/artworks/${fx.managedArtworkId}`, {
          data: { exhibitionIds: [id] },
        })
      ).status(),
    ).toBe(409)
    // And no new bake while it's marked ready (the admin's is still open).
    const bake = await gallerist.post(`/api/exhibitions/${id}/bake/uploads`, {
      data: { files: ['wall-light.png'] },
    })
    expect(bake.status()).toBe(409)
    expect(await codeOf(bake)).toBe('stage')
    expect((await gallerist.delete(`/api/exhibitions/${id}`)).status()).toBe(403)
  } finally {
    await stopViewingAs(gallerist)
  }
  expect(
    (await prisma.exhibition.findUnique({ where: { id }, select: { mainTitle: true } }))?.mainTitle,
  ).toBe(`E2E managed-show-${fx.tag}`)
})

test('they take it back to draft; only the admin sends it back, with a note', async () => {
  const id = fx.managedExhibitionId
  expect((await move(gallerist, id, { move: 'send-back', note: 'mine' })).status()).toBe(403)

  expect((await move(gallerist, id, { move: 'back-to-draft' })).status()).toBe(200)
  expect(await stageOf(id)).toBe('draft')
  // The bake still matches the room (nothing changed): ready again at once.
  expect((await move(gallerist, id, { move: 'mark-ready' })).status()).toBe(200)

  // A send-back needs its note.
  expect((await move(admin, id, { move: 'send-back' })).status()).toBe(400)
  expect((await move(admin, id, { move: 'send-back', note: 'Shorten the intro.' })).status()).toBe(
    200,
  )
  expect(await stageOf(id)).toBe('draft')

  // Open again for edits as the artist; the edit makes the bake out of date.
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  try {
    expect(
      (await gallerist.put(`/api/exhibitions/${id}`, { data: { wallColor: '#f0f0f0' } })).status(),
    ).toBe(200)
    expect(await codeOf(await move(gallerist, id, { move: 'mark-ready' }))).toBe('BAKE_STALE')
  } finally {
    await stopViewingAs(gallerist)
  }

  // Baked and checked again: ready.
  await writeBake(id, await loadBakeFingerprint(id), new Date().toISOString(), fx.galleristId)
  expect((await move(gallerist, id, { move: 'mark-ready' })).status()).toBe(200)
  const overview = (await (await gallerist.get('/api/gallerist/overview')).json()) as {
    exhibitions: { id: string; display: string }[]
  }
  expect(overview.exhibitions.find((e) => e.id === id)?.display).toBe('ready')
})

test('they can’t publish; the admin publishes it as it is, and that ends the round', async () => {
  const id = fx.managedExhibitionId
  expect(
    (await gallerist.put(`/api/exhibitions/${id}`, { data: { published: true } })).status(),
  ).toBe(403)

  await prisma.user.update({ where: { id: fx.managedId }, data: { published: true } })
  const res = await admin.put(`/api/exhibitions/${id}`, { data: { published: true } })
  expect(res.status()).toBe(200)
  const after = await prisma.exhibition.findUnique({
    where: { id },
    select: { published: true, stage: true },
  })
  expect(after).toEqual({ published: true, stage: 'draft' })
  const last = await prisma.exhibitionStageEvent.findFirst({
    where: { exhibitionId: id },
    orderBy: { createdAt: 'desc' },
  })
  expect(last?.kind).toBe('publish')

  const overview = (await (await gallerist.get('/api/gallerist/overview')).json()) as {
    exhibitions: { id: string; display: string }[]
  }
  expect(overview.exhibitions.find((e) => e.id === id)?.display).toBe('published')

  // Live with nothing new: nothing to re-publish.
  const nothing = await move(gallerist, id, { move: 'mark-ready' })
  expect(nothing.status()).toBe(409)
  expect(await codeOf(nothing)).toBe('nothing')

  // Off the site again before the fixture goes.
  expect((await admin.put(`/api/exhibitions/${id}`, { data: { published: false } })).status()).toBe(
    200,
  )
})

test('a show left at the first flow’s Submitted reads as ready to publish and moves like it', async () => {
  const id = fx.managedExhibitionId
  await prisma.exhibition.update({ where: { id }, data: { stage: 'submitted' } })
  const overview = (await (await gallerist.get('/api/gallerist/overview')).json()) as {
    exhibitions: { id: string; display: string }[]
  }
  expect(overview.exhibitions.find((e) => e.id === id)?.display).toBe('ready')
  expect((await move(gallerist, id, { move: 'back-to-draft' })).status()).toBe(200)
  expect(await stageOf(id)).toBe('draft')
})

test('an artist without a gallerist marks their own exhibition ready, never someone else’s', async ({
  browser,
}, testInfo) => {
  const artist = await prisma.user.findUnique({
    where: { email: process.env.E2E_ARTIST_EMAIL as string },
    select: { id: true, handler: true },
  })
  expect(artist).not.toBeNull()
  const created = await makeExhibition(artist!.id, artist!.handler, `artist-show-${fx.tag}`)
  artistExhibitionId = created.id
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL ?? 'http://localhost:3001',
    storageState: 'e2e/.auth/artist.json',
  })
  closers.push(() => context.close())
  const api = context.request

  expect(await codeOf(await move(api, created.id, { move: 'mark-ready' }))).toBe('BAKE_REQUIRED')
  await writeBake(
    created.id,
    await loadBakeFingerprint(created.id),
    new Date().toISOString(),
    artist!.id,
  )
  expect((await move(api, created.id, { move: 'mark-ready' })).status()).toBe(200)
  expect(await stageOf(created.id)).toBe('ready')
  expect(
    (await api.put(`/api/exhibitions/${created.id}`, { data: { published: true } })).status(),
  ).toBe(403)
  expect((await move(api, created.id, { move: 'send-back', note: 'x' })).status()).toBe(403)
  expect((await move(api, created.id, { move: 'back-to-draft' })).status()).toBe(200)

  // Someone else's: the same answer as a missing one.
  expect((await move(api, fx.managedExhibitionId, { move: 'mark-ready' })).status()).toBe(404)
})
