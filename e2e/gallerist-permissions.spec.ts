import { randomUUID } from 'node:crypto'

import { expect, test, type APIRequestContext, type Browser } from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'

import { getAdminCredentials, signInThroughUi } from './auth-helpers'

/**
 * docs/gallerists G1: the gallerist's rules, held server-side, called straight at the API (no UI):
 *  - she sees only her own account and the artists she manages;
 *  - she can never delete an artist;
 *  - she can never publish or unpublish, nor create a preview link;
 *  - she never gets an original's address (G5 adds the download route itself);
 *  - all of it still holds while she views as one of her artists.
 *
 * Throwaway fixtures (a gallerist, one artist she manages, one she doesn't, an exhibition and an
 * artwork each), removed afterwards with everything they wrote in the audit log.
 */

test.describe.configure({ mode: 'serial' })

const tag = `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
const PASSWORD = `Gallerist-${tag}-9!`

type Fixture = {
  galleristId: string
  galleristEmail: string
  managedId: string
  outsideId: string
  managedExhibitionId: string
  outsideExhibitionId: string
  managedArtworkId: string
  outsideArtworkId: string
  createdArtistIds: string[]
}

let fx: Fixture
let api: APIRequestContext
let closeBrowserContext: () => Promise<void>

async function makeUser(
  role: 'gallerist' | 'managed' | 'outside',
  extra: Record<string, unknown> = {},
) {
  return prisma.user.create({
    data: {
      name: 'E2E',
      lastName: `${role[0].toUpperCase()}${role.slice(1)} ${tag}`,
      handler: `e2e-${role}-${tag}`,
      email: `e2e-${role}-${tag}@example.com`,
      biography: '',
      userType: 'artist',
      ...extra,
    },
    select: { id: true, email: true },
  })
}

async function makeExhibition(userId: string, handler: string, name: string) {
  return prisma.exhibition.create({
    data: {
      userId,
      handler,
      mainTitle: `E2E ${name} ${tag}`,
      url: `e2e-${name}-${tag}`,
      spaceId: 'paris',
      status: 'current',
    },
    select: { id: true },
  })
}

async function makeArtwork(userId: string, name: string) {
  return prisma.artwork.create({
    data: {
      userId,
      name: `E2E ${name}`,
      slug: `e2e-${name}-${tag}`,
      title: `E2E ${name}`,
      // An original on file: its address must never reach her.
      originalImageUrl: `https://example.invalid/e2e-${name}-${tag}.tif`,
      originalWidth: 4000,
      originalHeight: 3000,
    },
    select: { id: true },
  })
}

async function signInAsGallerist(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await signInThroughUi(page, { email: fx.galleristEmail, password: PASSWORD })
  return { request: context.request, close: () => context.close() }
}

test.beforeAll(async ({ browser }, testInfo) => {
  const gallerist = await makeUser('gallerist', {
    galleristStatus: 'active',
    galleristSince: new Date(),
    password: await bcrypt.hash(PASSWORD, 10),
  })
  const managed = await makeUser('managed', {
    managedById: gallerist.id,
    managedSince: new Date(),
  })
  const outside = await makeUser('outside')
  const [managedExhibition, outsideExhibition, managedArtwork, outsideArtwork] = await Promise.all([
    makeExhibition(managed.id, `e2e-managed-${tag}`, 'managed-show'),
    makeExhibition(outside.id, `e2e-outside-${tag}`, 'outside-show'),
    makeArtwork(managed.id, 'managed-work'),
    makeArtwork(outside.id, 'outside-work'),
  ])
  fx = {
    galleristId: gallerist.id,
    galleristEmail: gallerist.email as string,
    managedId: managed.id,
    outsideId: outside.id,
    managedExhibitionId: managedExhibition.id,
    outsideExhibitionId: outsideExhibition.id,
    managedArtworkId: managedArtwork.id,
    outsideArtworkId: outsideArtwork.id,
    createdArtistIds: [],
  }
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  const session = await signInAsGallerist(browser, baseURL)
  api = session.request
  closeBrowserContext = session.close
})

test.afterAll(async () => {
  await closeBrowserContext?.()
  if (!fx) return
  const userIds = [fx.galleristId, fx.managedId, fx.outsideId, ...fx.createdArtistIds]
  try {
    await prisma.auditEvent.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { recordId: { in: userIds } }] },
    })
    await prisma.exhibition.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.artwork.deleteMany({ where: { userId: { in: userIds } } })
    // Managed artists first: they point at the gallerist.
    await prisma.user.deleteMany({
      where: { id: { in: userIds.filter((id) => id !== fx.galleristId) } },
    })
    await prisma.user.deleteMany({ where: { id: fx.galleristId } })
  } catch (error) {
    console.warn('[gallerist-permissions] cleanup failed:', error)
  }
})

const startViewingAs = (userId: string) =>
  api.post('/api/admin/impersonation', { data: { userId } })
const stopViewingAs = () => api.delete('/api/admin/impersonation')

test('she sees only herself and the artists she manages', async () => {
  const res = await api.get('/api/gallerist/overview')
  expect(res.status()).toBe(200)
  const overview = (await res.json()) as {
    artists: { id: string; isSelf: boolean }[]
    exhibitions: { id: string }[]
  }
  const artistIds = overview.artists.map((a) => a.id).sort()
  expect(artistIds).toEqual([fx.galleristId, fx.managedId].sort())
  expect(overview.artists.find((a) => a.isSelf)?.id).toBe(fx.galleristId)
  expect(overview.exhibitions.map((e) => e.id)).toEqual([fx.managedExhibitionId])

  // Another artist's draft is invisible, as a row and by id.
  const list = await api.get(`/api/exhibitions?userId=${fx.outsideId}`)
  expect(list.status()).toBe(200)
  expect(((await list.json()) as { id: string }[]).map((e) => e.id)).not.toContain(
    fx.outsideExhibitionId,
  )
  expect((await api.get(`/api/exhibitions/${fx.outsideExhibitionId}`)).status()).toBe(404)
})

test('she can view as her own artist only: never another artist, nor an admin', async () => {
  expect((await startViewingAs(fx.outsideId)).status()).toBe(403)
  expect((await startViewingAs(fx.galleristId)).status()).toBe(403)
  const admin = await prisma.user.findUnique({
    where: { email: getAdminCredentials().email },
    select: { id: true },
  })
  expect(admin).not.toBeNull()
  expect((await startViewingAs(admin!.id)).status()).toBe(403)
  // An unknown id reads the same as a refused one: no probing for accounts.
  expect((await startViewingAs(randomUUID())).status()).toBe(403)

  expect((await startViewingAs(fx.managedId)).status()).toBe(204)
  const started = await prisma.auditEvent.findFirst({
    where: { action: 'impersonation.start', actorId: fx.galleristId, recordId: fx.managedId },
  })
  expect(started?.actorRole).toBe('gallerist')
})

test('as her artist she edits, but never publishes, makes preview links or deletes', async () => {
  // Still viewing as the managed artist (previous test).
  const ex = `/api/exhibitions/${fx.managedExhibitionId}`
  const read = await api.get(ex)
  expect(read.status()).toBe(200)
  expect(((await read.json()) as { previewToken: unknown }).previewToken).toBeNull()

  // The positive control: the artist's own work goes through.
  expect((await api.put(ex, { data: { mainTitle: `E2E renamed ${tag}` } })).status()).toBe(200)

  for (const body of [
    { published: true },
    { published: false },
    { spacePublished: true },
    { previewEnabled: true },
    { hasPendingChanges: false },
    { mainTitle: 'mixed', published: true },
  ]) {
    const res = await api.put(ex, { data: body })
    expect(res.status(), JSON.stringify(body)).toBe(403)
  }
  const after = await prisma.exhibition.findUnique({
    where: { id: fx.managedExhibitionId },
    select: { published: true, spacePublished: true, previewEnabled: true, previewToken: true },
  })
  expect(after).toEqual({
    published: false,
    spacePublished: false,
    previewEnabled: false,
    previewToken: null,
  })

  expect((await api.delete(ex)).status()).toBe(403)
  expect((await api.delete(`/api/artworks/${fx.managedArtworkId}`)).status()).toBe(403)
  expect((await api.delete(`/api/users/${fx.managedId}`)).status()).toBe(403)

  // Her artist's artwork saves, and the reply never carries the original's address.
  const saved = await api.put(`/api/artworks/${fx.managedArtworkId}`, {
    data: { title: `E2E managed-work ${tag}` },
  })
  expect(saved.status()).toBe(200)
  expect(((await saved.json()) as { originalImageUrl: unknown }).originalImageUrl).toBeNull()

  // Nothing of the artist she doesn't manage, even now.
  expect(
    (
      await api.put(`/api/exhibitions/${fx.outsideExhibitionId}`, { data: { mainTitle: 'x' } })
    ).status(),
  ).toBe(403)
  expect(
    (await api.put(`/api/artworks/${fx.outsideArtworkId}`, { data: { title: 'x' } })).status(),
  ).toBe(403)

  expect(
    await prisma.exhibition.count({ where: { id: fx.managedExhibitionId } }),
    'the exhibition is still there',
  ).toBe(1)
})

test('as herself: no publishing, no deleting artists, profile text only', async () => {
  expect((await stopViewingAs()).status()).toBe(204)
  const ex = `/api/exhibitions/${fx.managedExhibitionId}`
  expect((await api.put(ex, { data: { published: true } })).status()).toBe(403)
  expect((await api.put(ex, { data: { previewEnabled: true } })).status()).toBe(403)
  expect((await api.delete(`/api/users/${fx.managedId}`)).status()).toBe(403)
  expect((await api.delete(`/api/users/${fx.outsideId}`)).status()).toBe(403)

  const managed = `/api/users/${fx.managedId}`
  expect((await api.put(managed, { data: { biography: '<p>E2E bio</p>' } })).status()).toBe(200)
  for (const body of [
    { email: `other-${tag}@example.com` },
    { published: true },
    { isFeatured: true },
    { userType: 'admin' },
  ]) {
    expect((await api.put(managed, { data: body })).status(), JSON.stringify(body)).toBe(403)
  }
  expect((await api.put(`/api/users/${fx.outsideId}`, { data: { biography: 'x' } })).status()).toBe(
    403,
  )
})

test('an artist she adds is hers, and she never gets their password', async () => {
  const res = await api.post('/api/artists', {
    data: {
      name: 'E2E',
      lastName: `Added ${tag}`,
      handler: `e2e-added-${tag}`,
      email: `e2e-added-${tag}@example.com`,
      userType: 'admin',
      password: 'Whatever-123!',
    },
  })
  expect(res.status()).toBe(201)
  const created = (await res.json()) as {
    id: string
    userType: string
    provisionalPassword?: string
  }
  fx.createdArtistIds.push(created.id)
  expect(created.userType).toBe('artist')
  expect(created.provisionalPassword).toBeUndefined()
  const row = await prisma.user.findUnique({
    where: { id: created.id },
    select: { managedById: true, mustChangePassword: true },
  })
  expect(row).toEqual({ managedById: fx.galleristId, mustChangePassword: true })
})

test('taking an artist away ends her view as them at once', async () => {
  expect((await startViewingAs(fx.managedId)).status()).toBe(204)
  expect((await api.get(`/api/exhibitions/${fx.managedExhibitionId}`)).status()).toBe(200)
  await prisma.user.update({ where: { id: fx.managedId }, data: { managedById: null } })
  try {
    // The cookie still names the artist; the server no longer honours it.
    expect((await api.get(`/api/exhibitions/${fx.managedExhibitionId}`)).status()).toBe(404)
    expect(
      (
        await api.put(`/api/exhibitions/${fx.managedExhibitionId}`, { data: { mainTitle: 'x' } })
      ).status(),
    ).toBe(403)
    const overview = (await (await api.get('/api/gallerist/overview')).json()) as {
      artists: { id: string }[]
    }
    expect(overview.artists.map((a) => a.id)).not.toContain(fx.managedId)
  } finally {
    await prisma.user.update({ where: { id: fx.managedId }, data: { managedById: fx.galleristId } })
    await stopViewingAs()
  }
})

test('the audit log is the admin’s alone', async () => {
  expect((await api.get('/api/admin/audit/export')).status()).toBe(403)
})
