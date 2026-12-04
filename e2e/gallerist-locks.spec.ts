import { expect, test, type APIRequestContext } from '@playwright/test'

import prisma from '@/lib/prisma'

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
 * docs/gallerists G3, at the API: one person edits a record at a time. The gallerist (viewing as
 * her artist) takes the exhibition's lock; the admin sees who has it and is refused a save; only
 * the admin takes over, after which her saves are refused; an expired lock is free; the version
 * check refuses a stale save; Active now and the list badges are scoped. Plus two G1 fixes: a
 * save's reply never carries the preview token to her, and her artist's profile saves with the
 * unchanged email the form always sends.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let gallerist: APIRequestContext
let admin: APIRequestContext
const closers: (() => Promise<void>)[] = []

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
  // Guarded: when sign-in failed in beforeAll there is no context, and the fixtures must still go.
  if (gallerist) await stopViewingAs(gallerist).catch(() => {})
  for (const close of closers) await close()
  await teardownGalleristFixture(fx)
})

type Reply = {
  status: string
  holder?: { name: string; asName: string | null }
  canTakeOver?: boolean
  takenFromMe?: boolean
}

const lock = async (
  api: APIRequestContext,
  action: 'acquire' | 'peek' | 'release' | 'take-over',
  recordId: string,
  recordType = 'exhibition',
) => {
  const res = await api.post('/api/locks', { data: { recordType, recordId, action } })
  return { status: res.status(), body: (await res.json().catch(() => null)) as Reply | null }
}

const exhibitionUrl = () => `/api/exhibitions/${fx.managedExhibitionId}`

test('she takes the lock as her artist; the admin sees it and is read-only', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)

  const mine = await lock(gallerist, 'acquire', fx.managedExhibitionId)
  expect(mine).toEqual({ status: 200, body: { status: 'mine' } })
  // The heartbeat is the same call.
  expect((await lock(gallerist, 'acquire', fx.managedExhibitionId)).body?.status).toBe('mine')

  const seen = await lock(admin, 'acquire', fx.managedExhibitionId)
  expect(seen.body?.status).toBe('held')
  expect(seen.body?.canTakeOver).toBe(true)
  expect(seen.body?.takenFromMe).toBe(false)
  expect(seen.body?.holder?.name).toBe(`E2E Gallerist ${fx.tag}`)
  expect(seen.body?.holder?.asName).toBe(`E2E Managed ${fx.tag}`)

  // The admin's save waits while she edits (a publish isn't an edit, so not tested here).
  const refused = await admin.put(exhibitionUrl(), { data: { mainTitle: 'x' } })
  expect(refused.status()).toBe(409)
  expect(((await refused.json()) as { code: string }).code).toBe('editing')

  // Her own save goes through.
  expect(
    (
      await gallerist.put(exhibitionUrl(), { data: { shortDescription: `E2E ${fx.tag}` } })
    ).status(),
  ).toBe(200)
})

test('she never takes over, and never locks another artist’s record', async () => {
  expect((await lock(gallerist, 'take-over', fx.managedExhibitionId)).status).toBe(403)
  expect((await lock(gallerist, 'acquire', fx.outsideExhibitionId)).status).toBe(404)
  expect((await lock(gallerist, 'acquire', fx.outsideArtworkId, 'artwork')).status).toBe(404)
  expect((await lock(gallerist, 'acquire', fx.outsideId, 'artist')).status).toBe(404)
})

test('Active now and the badges: the admin sees her; she sees only her artists’ records', async () => {
  const active = await admin.get('/api/admin/active-now')
  expect(active.status()).toBe(200)
  const body = (await active.json()) as {
    people: {
      id: string
      online: boolean
      editing: { recordId: string; asName: string | null }[]
    }[]
  }
  const her = body.people.find((p) => p.id === fx.galleristId)
  expect(her?.online).toBe(true)
  expect(her?.editing.map((e) => e.recordId)).toContain(fx.managedExhibitionId)
  expect((await gallerist.get('/api/admin/active-now')).status()).toBe(403)

  const badges = async (api: APIRequestContext, ids: string[]) =>
    (
      (await (await api.get(`/api/locks?type=exhibition&ids=${ids.join(',')}`)).json()) as {
        badges: Record<string, unknown>
      }
    ).badges
  expect(Object.keys(await badges(admin, [fx.managedExhibitionId]))).toEqual([
    fx.managedExhibitionId,
  ])
  // Her own lock isn't a badge for her.
  expect(await badges(gallerist, [fx.managedExhibitionId])).toEqual({})

  // A lock on an artist she doesn't manage stays invisible to her.
  await lock(admin, 'acquire', fx.outsideExhibitionId)
  expect(await badges(gallerist, [fx.outsideExhibitionId])).toEqual({})
  await lock(admin, 'release', fx.outsideExhibitionId)
})

test('the admin takes over: her editor is told, her saves are refused, it’s logged', async () => {
  expect((await lock(admin, 'take-over', fx.managedExhibitionId)).body?.status).toBe('mine')

  const after = await lock(gallerist, 'acquire', fx.managedExhibitionId)
  expect(after.body?.status).toBe('held')
  expect(after.body?.takenFromMe).toBe(true)
  expect(after.body?.canTakeOver).toBe(false)

  const refused = await gallerist.put(exhibitionUrl(), { data: { mainTitle: 'x' } })
  expect(refused.status()).toBe(409)
  expect(((await refused.json()) as { code: string }).code).toBe('editing')
  expect(
    (
      await gallerist.post(`/api/exhibitions/${fx.managedExhibitionId}/sections`, {
        data: { title: 'x' },
      })
    ).status(),
  ).toBe(409)

  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'lock.takeover', recordId: fx.managedExhibitionId },
  })
  expect(logged?.actorRole).toBe('admin')
  expect((logged?.details as { from?: string } | null)?.from).toBe(`E2E Gallerist ${fx.tag}`)

  // The admin leaves: it's free for her again.
  await lock(admin, 'release', fx.managedExhibitionId)
  expect((await lock(gallerist, 'peek', fx.managedExhibitionId)).body?.status).toBe('free')
  expect((await lock(gallerist, 'acquire', fx.managedExhibitionId)).body?.status).toBe('mine')
})

test('a lock with no heartbeat for 10 minutes is free', async () => {
  await prisma.editLock.updateMany({
    where: { recordType: 'exhibition', recordId: fx.managedExhibitionId },
    data: { heartbeatAt: new Date(Date.now() - 11 * 60_000) },
  })
  expect((await lock(admin, 'acquire', fx.managedExhibitionId)).body?.status).toBe('mine')
  // And her old lock no longer refuses the admin's save.
  expect(
    (
      await admin.put(exhibitionUrl(), { data: { shortDescription: `E2E admin ${fx.tag}` } })
    ).status(),
  ).toBe(200)
  await lock(admin, 'release', fx.managedExhibitionId)
})

test('the version check refuses a stale save and moves on with a good one', async () => {
  const { editVersion } = (await prisma.exhibition.findUniqueOrThrow({
    where: { id: fx.managedExhibitionId },
    select: { editVersion: true },
  })) as { editVersion: number }

  const ok = await gallerist.put(exhibitionUrl(), {
    data: { shortDescription: `E2E v1 ${fx.tag}`, editVersion },
  })
  expect(ok.status()).toBe(200)
  expect(((await ok.json()) as { editVersion: number }).editVersion).toBe(editVersion + 1)

  const stale = await gallerist.put(exhibitionUrl(), {
    data: { shortDescription: `E2E stale ${fx.tag}`, editVersion },
  })
  expect(stale.status()).toBe(409)
  expect(((await stale.json()) as { code: string }).code).toBe('stale')

  // The artwork editor's save too.
  const artwork = `/api/artworks/${fx.managedArtworkId}`
  const current = (
    await prisma.artwork.findUniqueOrThrow({
      where: { id: fx.managedArtworkId },
      select: { editVersion: true },
    })
  ).editVersion
  expect(
    (
      await gallerist.put(artwork, { data: { title: `E2E w ${fx.tag}`, editVersion: current } })
    ).status(),
  ).toBe(200)
  expect(
    (await gallerist.put(artwork, { data: { title: 'x', editVersion: current } })).status(),
  ).toBe(409)
})

test('G1 fixes: no preview token in a save’s reply; her artist’s profile saves with the email unchanged', async () => {
  await prisma.exhibition.update({
    where: { id: fx.managedExhibitionId },
    data: { previewToken: `e2e-token-${fx.tag}` },
  })
  try {
    const saved = await gallerist.put(exhibitionUrl(), { data: { shortDescription: 'E2E token' } })
    expect(saved.status()).toBe(200)
    expect(((await saved.json()) as { previewToken: unknown }).previewToken).toBeNull()
  } finally {
    await prisma.exhibition.update({
      where: { id: fx.managedExhibitionId },
      data: { previewToken: null },
    })
  }

  const profile = (await (await gallerist.get(`/api/users/${fx.managedId}`)).json()) as {
    name: string
    lastName: string
    handler: string
    email: string
    editVersion: number
  }
  const form = {
    name: profile.name,
    lastName: profile.lastName,
    handler: profile.handler,
    email: profile.email,
    biography: '<p>E2E bio</p>',
    editVersion: profile.editVersion,
  }
  expect((await gallerist.put(`/api/users/${fx.managedId}`, { data: form })).status()).toBe(200)
  // A changed email is still the admin's.
  expect(
    (
      await gallerist.put(`/api/users/${fx.managedId}`, {
        data: { ...form, email: `changed-${fx.tag}@example.com`, editVersion: undefined },
      })
    ).status(),
  ).toBe(403)
})

test('in a review stage it’s read-only for her: no lock to take', async () => {
  await prisma.exhibition.update({
    where: { id: fx.managedExhibitionId },
    data: { stage: 'submitted' },
  })
  try {
    expect((await lock(gallerist, 'acquire', fx.managedExhibitionId)).body?.status).toBe('stage')
    // The admin still edits it.
    expect((await lock(admin, 'acquire', fx.managedExhibitionId)).body?.status).toBe('mine')
    await lock(admin, 'release', fx.managedExhibitionId)
  } finally {
    await prisma.exhibition.update({
      where: { id: fx.managedExhibitionId },
      data: { stage: 'draft' },
    })
  }
})
