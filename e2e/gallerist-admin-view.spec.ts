import { expect, test, type APIRequestContext, type BrowserContext } from '@playwright/test'

import prisma from '@/lib/prisma'

import { getAdminCredentials } from './auth-helpers'
import {
  setupGalleristFixture,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerists ("When the admin impersonates a gallerist, they see exactly what the gallerist
 * sees, and can impersonate any artist that gallerist can"): an admin viewing as a gallerist IS
 * her. Her pages and data, her limits, one level further as her own artists only (with her limits
 * there too), Stop one step at a time, and the admin pages always the admin's. The audit log, edit
 * locks and the like name the admin.
 *
 * Throwaway fixtures (gallerist-helpers), removed afterwards with what they wrote in the audit log.
 * The admin's session is globalSetup's: no extra login.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let context: BrowserContext
let admin: APIRequestContext
let adminId: string

type SessionBody = {
  user?: { id: string; galleristStatus?: string | null }
  impersonating?: { id: string }
  admin?: { id: string; galleristName: string }
}

const session = async (): Promise<SessionBody> =>
  (await (await admin.get('/api/auth/session')).json()) as SessionBody

const latest = (where: Parameters<typeof prisma.auditEvent.findFirst>[0]) =>
  prisma.auditEvent.findFirst({ ...where, orderBy: { createdAt: 'desc' } })

test.beforeAll(async ({ browser }, testInfo) => {
  fx = await setupGalleristFixture()
  context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL ?? 'http://localhost:3001',
    storageState: 'e2e/.auth/admin.json',
  })
  admin = context.request
  const row = await prisma.user.findUnique({
    where: { email: getAdminCredentials().email },
    select: { id: true },
  })
  expect(row).not.toBeNull()
  adminId = row!.id
})

test.afterAll(async () => {
  await admin?.delete('/api/admin/impersonation').catch(() => {})
  await context?.close()
  await teardownGalleristFixture(fx)
})

test('viewing as a gallerist, the admin is her: her data, her limits', async () => {
  expect((await viewAs(admin, fx.galleristId)).status()).toBe(204)
  const s = await session()
  expect(s.user?.id).toBe(fx.galleristId)
  expect(s.user?.galleristStatus).toBe('active')
  expect(s.admin?.id).toBe(adminId)
  expect(s.impersonating).toBeUndefined()

  // Her gallerist pages' data: herself and the artist she manages, nobody else.
  const overview = await admin.get('/api/gallerist/overview')
  expect(overview.status()).toBe(200)
  const { artists } = (await overview.json()) as { artists: { id: string }[] }
  expect(artists.map((a) => a.id).sort()).toEqual([fx.galleristId, fx.managedId].sort())

  // What only the admin may do is refused, as it is to her.
  expect((await admin.get('/api/admin/gallerists')).status()).toBe(403)
  expect((await admin.get('/api/admin/audit/export')).status()).toBe(403)
  expect((await admin.get(`/api/exhibitions/${fx.outsideExhibitionId}`)).status()).toBe(404)

  const started = await latest({
    where: { action: 'impersonation.start', actorId: adminId, recordId: fx.galleristId },
  })
  expect(started?.actorRole).toBe('admin')
  expect(started?.recordType).toBe('gallerist')
})

test('as her, the admin views as her artists only, with her limits there too', async () => {
  expect((await viewAs(admin, fx.outsideId)).status()).toBe(403)
  expect((await viewAs(admin, fx.managedId)).status()).toBe(204)
  const s = await session()
  expect(s.user?.id).toBe(fx.galleristId)
  expect(s.impersonating?.id).toBe(fx.managedId)
  expect(s.admin?.id).toBe(adminId)

  const ex = `/api/exhibitions/${fx.managedExhibitionId}`
  const read = await admin.get(ex)
  expect(read.status()).toBe(200)
  expect(((await read.json()) as { previewToken: unknown }).previewToken).toBeNull()
  // The artist's own work goes through; publishing never does, for her.
  expect(
    (await admin.put(ex, { data: { mainTitle: `E2E admin as her ${fx.tag}` } })).status(),
  ).toBe(200)
  expect((await admin.put(ex, { data: { published: true } })).status()).toBe(403)

  // The log names the admin, acting as the artist via her.
  const nested = await latest({
    where: { action: 'impersonation.start', actorId: adminId, recordId: fx.managedId },
  })
  expect(nested?.asUserId).toBe(fx.galleristId)
  const edit = await latest({
    where: { action: 'exhibition.update', recordId: fx.managedExhibitionId },
  })
  expect(edit?.actorId).toBe(adminId)
  expect(edit?.actorRole).toBe('admin')
  expect(edit?.asUserId).toBe(fx.managedId)
  expect(edit?.asUserName).toContain(' via ')
})

test('an artist taken from her drops only that level', async () => {
  await prisma.user.update({ where: { id: fx.managedId }, data: { managedById: null } })
  try {
    const s = await session()
    expect(s.user?.id).toBe(fx.galleristId)
    expect(s.impersonating).toBeUndefined()
  } finally {
    await prisma.user.update({
      where: { id: fx.managedId },
      data: { managedById: fx.galleristId },
    })
  }
  expect((await session()).impersonating?.id).toBe(fx.managedId)
})

test('Stop steps back to her; as her he adds her artists; a full stop is the admin', async () => {
  expect((await admin.delete('/api/admin/impersonation?only=artist')).status()).toBe(204)
  let s = await session()
  expect(s.user?.id).toBe(fx.galleristId)
  expect(s.impersonating).toBeUndefined()
  expect(s.admin?.id).toBe(adminId)
  const ended = await latest({
    where: { action: 'impersonation.end', actorId: adminId, recordId: fx.managedId },
  })
  expect(ended?.asUserId).toBe(fx.galleristId)

  // Again with no artist: still her (her "My artist studio").
  expect((await admin.delete('/api/admin/impersonation?only=artist')).status()).toBe(204)
  expect((await session()).user?.id).toBe(fx.galleristId)

  // Add artist, as her: hers from the start, no password handed out.
  const added = await admin.post('/api/artists', {
    data: {
      name: 'E2E',
      lastName: `Added ${fx.tag}`,
      handler: `e2e-added-${fx.tag}`,
      email: `e2e-added-${fx.tag}@example.com`,
    },
  })
  expect(added.status()).toBe(201)
  const artist = (await added.json()) as { id: string; provisionalPassword?: string }
  fx.createdArtistIds.push(artist.id)
  expect(artist.provisionalPassword).toBeUndefined()
  const row = await prisma.user.findUnique({
    where: { id: artist.id },
    select: { managedById: true },
  })
  expect(row?.managedById).toBe(fx.galleristId)

  // Her password is never changed by anyone viewing as her.
  const password = await admin.post('/api/auth/change-password', {
    data: { newPassword: 'E2e-never-set-9!x', currentPassword: 'not-hers' },
  })
  expect(password.status()).toBe(403)

  expect((await admin.delete('/api/admin/impersonation')).status()).toBe(204)
  s = await session()
  expect(s.user?.id).toBe(adminId)
  expect(s.admin).toBeUndefined()
  expect(s.impersonating).toBeUndefined()
  const over = await latest({
    where: { action: 'impersonation.end', actorId: adminId, recordId: fx.galleristId },
  })
  expect(over).not.toBeNull()
})

test('a hand-made two-level cookie grants nothing beyond her rules', async ({ baseURL }) => {
  const url = baseURL ?? 'http://localhost:3001'
  const forge = (value: string) =>
    context.addCookies([{ name: 'impersonating', value, url, httpOnly: true, sameSite: 'Lax' }])
  try {
    // Through her, to an artist who isn't hers: her, and no further.
    await forge(`${adminId}:${fx.galleristId}:${fx.outsideId}`)
    let s = await session()
    expect(s.user?.id).toBe(fx.galleristId)
    expect(s.impersonating).toBeUndefined()

    // Two levels without a gallerist first: nothing at all.
    await forge(`${adminId}:${fx.outsideId}:${fx.managedId}`)
    s = await session()
    expect(s.user?.id).toBe(adminId)
    expect(s.admin).toBeUndefined()
    expect(s.impersonating).toBeUndefined()
  } finally {
    await context.clearCookies({ name: 'impersonating' })
  }
})

test('in the browser: her pages, her artist as her, and back to the admin', async () => {
  const page = await context.newPage()
  expect((await viewAs(admin, fx.galleristId)).status()).toBe(204)

  await page.goto('/gallerist')
  const adminLine = page.getByText(
    'You’re signed in as an admin. You see what this gallerist sees.',
  )
  await expect(adminLine).toBeVisible()

  await page.getByRole('button', { name: `View the studio as E2E Managed ${fx.tag}` }).click()
  await page.waitForURL('**/dashboard')
  await expect(
    page.getByText('You’re signed in as an admin, viewing as E2E (gallerist).', { exact: false }),
  ).toBeVisible()
  // Her limits in her artist's studio: no Sales.
  await expect(page.getByRole('link', { name: 'Sales', exact: true })).toHaveCount(0)

  // Stop: back to her pages, still her.
  await page.getByRole('button', { name: 'Stop impersonating' }).first().click()
  await page.waitForURL('**/gallerist')
  await expect(adminLine).toBeVisible()
  expect((await session()).user?.id).toBe(fx.galleristId)

  // Her own studio stays hers: only an admin viewing as nobody is sent to the admin dashboard.
  const studio = await page.request.get('/dashboard', { maxRedirects: 0 })
  expect(studio.status()).toBe(200)
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
  await expect(adminLine).toBeVisible()

  // An admin page ends the view and loads as the admin.
  await page.goto('/admin/dashboard')
  await expect.poll(async () => (await session()).user?.id, { timeout: 15_000 }).toBe(adminId)
  await expect(page).toHaveURL(/\/admin\/dashboard/)
  await page.close()
})
