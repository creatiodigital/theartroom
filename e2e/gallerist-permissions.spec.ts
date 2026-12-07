import { randomUUID } from 'node:crypto'

import { expect, test, type APIRequestContext } from '@playwright/test'

import prisma from '@/lib/prisma'

import { getAdminCredentials } from './auth-helpers'
import {
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs as stop,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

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

let fx: GalleristFixture
let api: APIRequestContext
let closeBrowserContext: () => Promise<void>
let tag: string

test.beforeAll(async ({ browser }, testInfo) => {
  fx = await setupGalleristFixture()
  tag = fx.tag
  const session = await signInAsGallerist(
    browser,
    testInfo.project.use.baseURL ?? 'http://localhost:3001',
    fx,
  )
  api = session.request
  closeBrowserContext = session.close
})

test.afterAll(async () => {
  await closeBrowserContext?.()
  await teardownGalleristFixture(fx)
})

const startViewingAs = (userId: string) => viewAs(api, userId)
const stopViewingAs = () => stop(api)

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
