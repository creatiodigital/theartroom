import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test'

import prisma from '@/lib/prisma'

import { getAdminCredentials } from './auth-helpers'
import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerists G6, at the API: the admin invites gallerists (a new account, or the artist with
 * that email), moves and removes artists, deactivates and reactivates. Taking an artist away ends
 * her access at once and releases her locks; deactivating ends her role and her sessions, gives
 * her artists back, deletes nothing. None of it is a gallerist's to do.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let gallerist: APIRequestContext
let admin: APIRequestContext
let anonymous: APIRequestContext
let baseURL: string
let invitedId: string
const closers: (() => Promise<void>)[] = []

const PASSWORD = 'Gallerist-e2e-Invite-9!'

const managedBy = (api: APIRequestContext, artistIds: string[], galleristId: string | null) =>
  api.post('/api/admin/managed-by', { data: { artistIds, galleristId } })

const act = (id: string, action: string) =>
  admin.post(`/api/admin/gallerists/${id}`, { data: { action } })

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  const asAdmin = await adminApi(browser, baseURL)
  gallerist = asGallerist.request
  admin = asAdmin.request
  anonymous = await playwrightRequest.newContext({ baseURL })
  closers.push(asGallerist.close, asAdmin.close, () => anonymous.dispose())
})

test.afterAll(async () => {
  for (const close of closers) await close()
  await teardownGalleristFixture(fx)
})

test('none of it is hers: the Team routes refuse a gallerist', async () => {
  expect((await gallerist.get('/api/admin/gallerists')).status()).toBe(403)
  expect(
    (
      await gallerist.post('/api/admin/gallerists', {
        data: { name: 'x', lastName: 'y', email: `e2e-nope-${fx.tag}@example.com` },
      })
    ).status(),
  ).toBe(403)
  expect((await managedBy(gallerist, [fx.outsideId], fx.galleristId)).status()).toBe(403)
  expect(
    (await gallerist.post(`/api/admin/gallerists/${fx.galleristId}`, { data: { action: 'deactivate' } })).status(),
  ).toBe(403)
})

test('invite: a new account, invited until the password is set through the link', async () => {
  const email = `e2e-invited-${fx.tag}@example.com`
  const invited = await admin.post('/api/admin/gallerists', {
    data: { name: 'E2E', lastName: `Invited ${fx.tag}`, email, artistIds: [fx.outsideId] },
  })
  expect(invited.status()).toBe(200)
  invitedId = ((await invited.json()) as { id: string }).id
  fx.createdArtistIds.push(invitedId)

  const row = await prisma.user.findUniqueOrThrow({
    where: { id: invitedId },
    select: { galleristStatus: true, password: true, magicLinkToken: true, userType: true },
  })
  expect(row).toMatchObject({ galleristStatus: 'invited', password: null, userType: 'artist' })
  expect(row.magicLinkToken).toBeTruthy()
  // The artist assigned with the invite is hers already.
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: fx.outsideId }, select: { managedById: true } }))
      .managedById,
  ).toBe(invitedId)

  const list = (await (await admin.get('/api/admin/gallerists')).json()) as {
    rows: { id: string; status: string; artists: number }[]
  }
  expect(list.rows.find((r) => r.id === invitedId)).toMatchObject({ status: 'invited', artists: 1 })

  // She sets her password through the link: active.
  const set = await anonymous.post('/api/auth/reset-password', {
    data: { token: row.magicLinkToken, password: PASSWORD },
  })
  expect(set.status()).toBe(200)
  const after = await prisma.user.findUniqueOrThrow({
    where: { id: invitedId },
    select: { galleristStatus: true, galleristSince: true },
  })
  expect(after.galleristStatus).toBe('active')
  expect(after.galleristSince).not.toBeNull()
  expect(
    await prisma.auditEvent.count({ where: { action: 'gallerist.activate', recordId: invitedId } }),
  ).toBe(1)
})

test('invite an existing artist: only by linking the account with that email', async () => {
  const artist = await prisma.user.create({
    data: {
      name: 'E2E',
      lastName: `Linked ${fx.tag}`,
      handler: `e2e-linked-${fx.tag}`,
      email: `e2e-linked-${fx.tag}@example.com`,
      biography: '',
      userType: 'artist',
    },
    select: { id: true, email: true },
  })
  fx.createdArtistIds.push(artist.id)

  const found = (await (
    await admin.get(`/api/admin/gallerists/lookup?email=${encodeURIComponent(artist.email!)}`)
  ).json()) as { account: { id: string } | null }
  expect(found.account?.id).toBe(artist.id)

  const body = { name: 'x', lastName: 'y', email: artist.email }
  expect((await admin.post('/api/admin/gallerists', { data: body })).status()).toBe(409)
  const linked = await admin.post('/api/admin/gallerists', {
    data: { ...body, linkAccountId: artist.id },
  })
  expect(linked.status()).toBe(200)
  expect(((await linked.json()) as { id: string }).id).toBe(artist.id)
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: artist.id }, select: { galleristStatus: true } }))
      .galleristStatus,
  ).toBe('invited')

  // Cancel invite: not a gallerist, the link stops working, the account stays.
  const { magicLinkToken } = await prisma.user.findUniqueOrThrow({
    where: { id: artist.id },
    select: { magicLinkToken: true },
  })
  expect((await act(artist.id, 'cancel-invite')).status()).toBe(200)
  const canceled = await prisma.user.findUnique({
    where: { id: artist.id },
    select: { galleristStatus: true, magicLinkToken: true },
  })
  expect(canceled).toEqual({ galleristStatus: null, magicLinkToken: null })
  expect(
    (
      await anonymous.post('/api/auth/reset-password', {
        data: { token: magicLinkToken, password: PASSWORD },
      })
    ).status(),
  ).toBe(400)
})

test('make gallerist: an artist already in the gallery becomes one at once, no invite', async () => {
  const artist = await prisma.user.create({
    data: {
      name: 'E2E',
      lastName: `Made ${fx.tag}`,
      handler: `e2e-made-${fx.tag}`,
      email: `e2e-made-${fx.tag}@example.com`,
      biography: '',
      userType: 'artist',
      // Managed by the fixture's gallerist: a gallerist is never managed by another.
      managedById: fx.galleristId,
      managedSince: new Date(),
    },
    select: { id: true },
  })
  fx.createdArtistIds.push(artist.id)

  // Not a gallerist's to do.
  expect(
    (
      await gallerist.post(`/api/admin/gallerists/${artist.id}`, { data: { action: 'make' } })
    ).status(),
  ).toBe(403)

  const made = await admin.post(`/api/admin/gallerists/${artist.id}`, {
    data: { action: 'make', artistIds: [fx.outsideId] },
  })
  expect(made.status()).toBe(200)
  const row = await prisma.user.findUniqueOrThrow({
    where: { id: artist.id },
    select: {
      galleristStatus: true,
      galleristSince: true,
      managedById: true,
      magicLinkToken: true,
    },
  })
  expect(row.galleristStatus).toBe('active')
  expect(row.galleristSince).not.toBeNull()
  // Back to The Art Room first; no invite link was made.
  expect(row.managedById).toBeNull()
  expect(row.magicLinkToken).toBeNull()
  // The artist assigned with it is theirs.
  expect(
    (
      await prisma.user.findUniqueOrThrow({
        where: { id: fx.outsideId },
        select: { managedById: true },
      })
    ).managedById,
  ).toBe(artist.id)
  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'gallerist.make', recordId: artist.id },
  })
  expect(logged?.actorRole).toBe('admin')

  // Once only; never an admin.
  expect((await act(artist.id, 'make')).status()).toBe(409)
  const adminRow = await prisma.user.findUniqueOrThrow({
    where: { email: getAdminCredentials().email },
    select: { id: true },
  })
  expect((await act(adminRow.id, 'make')).status()).toBe(400)

  // The outside artist back to The Art Room, as the later tests expect.
  expect((await managedBy(admin, [fx.outsideId], null)).status()).toBe(200)
})

test('moving an artist away ends her access to them at once and releases her locks', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  expect(
    (
      await gallerist.post('/api/locks', {
        data: { recordType: 'exhibition', recordId: fx.managedExhibitionId, action: 'acquire' },
      })
    ).status(),
  ).toBe(200)

  // Only artists, only to a gallerist.
  expect((await managedBy(admin, [fx.managedId], fx.outsideId)).status()).toBe(400)
  expect((await managedBy(admin, [invitedId], fx.galleristId)).status()).toBe(400)

  const moved = await managedBy(admin, [fx.managedId], invitedId)
  expect(moved.status()).toBe(200)
  expect(((await moved.json()) as { changed: number }).changed).toBe(1)

  expect(
    await prisma.editLock.count({ where: { holderId: fx.galleristId, recordId: fx.managedExhibitionId } }),
  ).toBe(0)
  // Her view as that artist is gone: the next request is herself again, and she can't go back.
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(403)
  const logged = await prisma.auditEvent.findFirst({
    where: { action: 'artist.reassign', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
  })
  expect(logged?.details).toEqual({ from: `E2E Gallerist ${fx.tag}`, to: `E2E Invited ${fx.tag}` })

  // Remove: back to The Art Room. Then hers again for the next test.
  expect((await managedBy(admin, [fx.managedId], null)).status()).toBe(200)
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: fx.managedId }, select: { managedById: true } }))
      .managedById,
  ).toBeNull()
  expect((await managedBy(admin, [fx.managedId], fx.galleristId)).status()).toBe(200)
})

test('deactivate: role and sessions end, locks go, artists come back, nothing is deleted', async () => {
  expect((await viewAs(gallerist, fx.managedId)).status()).toBe(204)
  await gallerist.post('/api/locks', {
    data: { recordType: 'exhibition', recordId: fx.managedExhibitionId, action: 'acquire' },
  })
  const stageBefore = (
    await prisma.exhibition.findUniqueOrThrow({
      where: { id: fx.managedExhibitionId },
      select: { stage: true },
    })
  ).stage

  const response = await act(fx.galleristId, 'deactivate')
  expect(response.status()).toBe(200)
  expect(((await response.json()) as { artists: string[] }).artists).toEqual([`E2E Managed ${fx.tag}`])

  const her = await prisma.user.findUniqueOrThrow({
    where: { id: fx.galleristId },
    select: { galleristStatus: true, sessionsRevokedAt: true },
  })
  expect(her.galleristStatus).toBe('deactivated')
  expect(her.sessionsRevokedAt).not.toBeNull()
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: fx.managedId }, select: { managedById: true } }))
      .managedById,
  ).toBeNull()
  expect(await prisma.editLock.count({ where: { holderId: fx.galleristId } })).toBe(0)
  // Nothing deleted, nothing moved on.
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: fx.managedExhibitionId },
    select: { stage: true },
  })
  expect(exhibition?.stage).toBe(stageBefore)

  // Her open session ended: she's signed out.
  const session = (await (await gallerist.get('/api/auth/session')).json()) as {
    user?: unknown
  } | null
  expect(session?.user).toBeUndefined()
  expect((await gallerist.get('/api/gallerist/overview')).status()).toBe(403)

  // Only an active gallerist is deactivated; reactivate gives access back, with no artists.
  expect((await act(fx.galleristId, 'deactivate')).status()).toBe(409)
  expect((await act(fx.galleristId, 'reactivate')).status()).toBe(200)
  const back = await prisma.user.findUniqueOrThrow({
    where: { id: fx.galleristId },
    select: { galleristStatus: true, _count: { select: { managedArtists: true } } },
  })
  expect(back).toEqual({ galleristStatus: 'active', _count: { managedArtists: 0 } })
})
