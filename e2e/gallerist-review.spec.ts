import { expect, test, type APIRequestContext } from '@playwright/test'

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
 * docs/gallerists G2, at the API: the gallerist submits her artist's draft, it locks for her (as
 * herself and as the artist), only the admin approves, sends back (with a note), marks ready and
 * publishes — and the publish ends the round at draft. An artist without a gallerist can't submit.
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
  for (const close of closers) await close()
  if (artistExhibitionId) {
    await prisma.exhibition.deleteMany({ where: { id: artistExhibitionId } }).catch(() => {})
  }
  await teardownGalleristFixture(fx)
})

const stageOf = async (id: string) =>
  (await prisma.exhibition.findUnique({ where: { id }, select: { stage: true } }))?.stage
const moveUrl = (id: string) => `/api/exhibitions/${id}/stage`

test('she submits her artist’s draft, with a message', async () => {
  const res = await gallerist.post(moveUrl(fx.managedExhibitionId), {
    data: { move: 'submit', note: 'The night sounds start quietly on purpose.' },
  })
  expect(res.status()).toBe(200)
  expect(await stageOf(fx.managedExhibitionId)).toBe('submitted')
  const event = await prisma.exhibitionStageEvent.findFirst({
    where: { exhibitionId: fx.managedExhibitionId, kind: 'submit' },
  })
  expect(event).toMatchObject({ byId: fx.galleristId, byRole: 'gallerist', stage: 'submitted' })
  expect(event?.note).toBe('The night sounds start quietly on purpose.')

  // Not twice, and never someone else's.
  expect(
    (await gallerist.post(moveUrl(fx.managedExhibitionId), { data: { move: 'submit' } })).status(),
  ).toBe(409)
  expect(
    (await gallerist.post(moveUrl(fx.outsideExhibitionId), { data: { move: 'submit' } })).status(),
  ).toBe(404)
})

test('submitted, it is locked for her, as herself and as the artist', async () => {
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
    expect((await gallerist.delete(`/api/exhibitions/${id}`)).status()).toBe(403)
  } finally {
    await stopViewingAs(gallerist)
  }
  expect(
    (await prisma.exhibition.findUnique({ where: { id }, select: { mainTitle: true } }))?.mainTitle,
  ).toBe(`E2E managed-show-${fx.tag}`)
})

test('only the admin reviews: approve, send back (with a note), ready, back to production', async () => {
  const id = fx.managedExhibitionId
  for (const move of ['approve', 'send-back', 'ready', 'back-to-production']) {
    const res = await gallerist.post(moveUrl(id), { data: { move, note: 'mine' } })
    expect(res.status(), move).toBe(403)
  }

  expect((await admin.post(moveUrl(id), { data: { move: 'approve' } })).status()).toBe(200)
  expect(await stageOf(id)).toBe('in_production')

  // A send-back needs its note.
  expect((await admin.post(moveUrl(id), { data: { move: 'send-back' } })).status()).toBe(400)
  expect(
    (
      await admin.post(moveUrl(id), { data: { move: 'send-back', note: 'Shorten the intro.' } })
    ).status(),
  ).toBe(200)
  expect(await stageOf(id)).toBe('draft')

  // Open again for her artist's edits.
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  expect(
    (
      await gallerist.put(`/api/exhibitions/${id}`, { data: { mainTitle: `E2E again ${fx.tag}` } })
    ).status(),
  ).toBe(200)
  await stopViewingAs(gallerist)

  // The round again, to ready and back.
  expect((await gallerist.post(moveUrl(id), { data: { move: 'submit' } })).status()).toBe(200)
  expect((await admin.post(moveUrl(id), { data: { move: 'approve' } })).status()).toBe(200)
  expect((await admin.post(moveUrl(id), { data: { move: 'ready' } })).status()).toBe(200)
  expect(await stageOf(id)).toBe('ready')
  expect((await admin.post(moveUrl(id), { data: { move: 'back-to-production' } })).status()).toBe(
    200,
  )
  expect((await admin.post(moveUrl(id), { data: { move: 'ready' } })).status()).toBe(200)

  const overview = (await (await gallerist.get('/api/gallerist/overview')).json()) as {
    exhibitions: { id: string; display: string }[]
  }
  expect(overview.exhibitions.find((e) => e.id === id)?.display).toBe('ready')
})

test('she still can’t publish a ready exhibition; the admin’s publish ends the round', async () => {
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

  // Off the site again before the fixture goes.
  expect((await admin.put(`/api/exhibitions/${id}`, { data: { published: false } })).status()).toBe(
    200,
  )
})

test('an artist without a gallerist can’t submit (that flow stays the admin’s)', async ({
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
  const res = await context.request.post(moveUrl(created.id), { data: { move: 'submit' } })
  expect(res.status()).toBe(403)
  expect(await stageOf(created.id)).toBe('draft')
})
