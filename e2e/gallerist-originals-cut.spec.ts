import { expect, test, type APIRequestContext } from '@playwright/test'

import { detailsText } from '@/lib/gallerists/auditFormat'
import { currentMadridYear, loadCutPanel } from '@/lib/galleristCut/panel'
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
import { signInAsPlainAdmin } from './plain-admin-helpers'

/**
 * A gallerist's cut on originals (docs/unique-sales UQ2): its own % per managed artist, separate
 * from the prints' one, with the same history. Only the super admin changes it.
 */

test.describe.configure({ mode: 'serial' })
// The super admin.
test.use({ storageState: 'e2e/.auth/admin.json' })

let fx: GalleristFixture
let owner: APIRequestContext
let ownerId: string
let baseURL: string
const closers: (() => Promise<void>)[] = []

const putCut = (
  api: APIRequestContext,
  pct: string,
  was: number | null,
  kind?: string,
  artistId = fx.managedId,
) => api.put(`/api/admin/gallerist-cuts/${artistId}`, { data: { pct, was, kind } })

const cutsOf = (artistId: string) =>
  prisma.user.findUniqueOrThrow({
    where: { id: artistId },
    select: { galleristCutPct: true, galleristOriginalsCutPct: true },
  })

const historyRows = (kind: 'prints' | 'originals') =>
  prisma.galleristCutChange.findMany({
    where: { artistId: fx.managedId, kind },
    orderBy: { at: 'asc' },
  })

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asOwner = await adminApi(browser, baseURL)
  owner = asOwner.request
  closers.push(asOwner.close)
  ownerId = (
    await prisma.user.findFirstOrThrow({
      where: { email: process.env.E2E_ADMIN_EMAIL as string },
      select: { id: true },
    })
  ).id
})

test.afterAll(async () => {
  await stopViewingAs(owner).catch(() => {})
  for (const close of closers) await close()
  await teardownGalleristFixture(fx)
})

test('only the super admin changes it: another admin, the gallerist, and the owner viewing as them are refused', async ({
  browser,
}) => {
  const gallerist = await signInAsGallerist(browser, baseURL, fx)
  const admin = await signInAsPlainAdmin(browser, baseURL)
  try {
    expect((await putCut(gallerist.request, '30', null, 'originals')).status()).toBe(403)
    expect((await putCut(admin.request, '30', null, 'originals')).status()).toBe(403)
    expect((await viewAs(owner, fx.galleristId)).status()).toBe(204)
    expect((await putCut(owner, '30', null, 'originals')).status()).toBe(403)
    expect((await stopViewingAs(owner)).ok()).toBe(true)
    expect(await cutsOf(fx.managedId)).toEqual({
      galleristCutPct: null,
      galleristOriginalsCutPct: null,
    })
    expect(await historyRows('originals')).toHaveLength(0)

    // They read it, with nothing to press.
    await prisma.user.update({
      where: { id: fx.managedId },
      data: { galleristOriginalsCutPct: 12.5 },
      select: { id: true },
    })
    await admin.page.goto(`/admin/gallerists/${fx.galleristId}`)
    await expect(admin.page.getByText('12.5%')).toBeVisible()
    await expect(admin.page.getByRole('button', { name: /originals cut/ })).toHaveCount(0)
  } finally {
    await prisma.user.update({
      where: { id: fx.managedId },
      data: { galleristOriginalsCutPct: null },
      select: { id: true },
    })
    await gallerist.close()
    await admin.close()
  }
})

test('set on the page: stored apart from the prints cut, with its own history and audit line', async ({
  page,
}) => {
  expect((await putCut(owner, '20', null)).status(), 'no kind means prints, as before').toBe(200)

  const { name, lastName } = await prisma.user.findUniqueOrThrow({
    where: { id: fx.managedId },
    select: { name: true, lastName: true },
  })
  const artist = `${name} ${lastName}`
  await page.goto(`/admin/gallerists/${fx.galleristId}`)
  await page.getByRole('button', { name: `Set ${artist}’s originals cut` }).click()
  await page.getByLabel(`Originals cut for ${artist}, in percent`).fill('35')
  await page.getByRole('button', { name: 'Save' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('originals')
  await dialog.getByRole('button', { name: 'Set to 35%' }).click()
  await expect(page.getByText(`${artist}’s originals cut is now 35%`)).toBeVisible()

  expect(await cutsOf(fx.managedId)).toEqual({ galleristCutPct: 20, galleristOriginalsCutPct: 35 })
  const rows = await historyRows('originals')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    galleristId: fx.galleristId,
    oldPct: null,
    newPct: 35,
    byId: ownerId,
  })
  expect(await historyRows('prints')).toHaveLength(1)

  const audit = await prisma.auditEvent.findFirstOrThrow({
    where: { action: 'artist.cut', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
  })
  expect(audit.actorId).toBe(ownerId)
  expect(detailsText(audit)).toContain('Originals cut no cut set → 35%')
})

test('refused: a wrong value, an unknown kind, a change made meanwhile, an artist with no gallerist', async () => {
  expect((await putCut(owner, '120', 35, 'originals')).status()).toBe(400)
  expect((await putCut(owner, '40', 35, 'sculptures')).status()).toBe(400)
  // `was` is compared with the originals cut (35), never the prints one (20).
  expect((await putCut(owner, '40', 20, 'originals')).status()).toBe(409)
  expect((await putCut(owner, '40', null, 'originals', fx.outsideId)).status()).toBe(409)
  expect(await cutsOf(fx.managedId)).toEqual({ galleristCutPct: 20, galleristOriginalsCutPct: 35 })
  expect(await historyRows('originals')).toHaveLength(1)
})

test('the panel keeps the two cuts and their histories apart', async () => {
  const load = async () => {
    const panel = await loadCutPanel(ownerId, currentMadridYear())
    const group = panel.groups.find((g) => g.gallerist.id === fx.galleristId)
    return group?.artists.find((a) => a.id === fx.managedId)
  }
  const on = await load()
  expect(on?.pct).toBe(20)
  expect(on?.history.map((h) => h.pct)).toEqual([20])
  expect(on?.originals.pct).toBe(35)
  expect(on?.originals.history.map((h) => h.pct)).toEqual([35])

  // The cut switch covers both: off reads 0%, and refuses a change.
  await prisma.user.update({
    where: { id: fx.galleristId },
    data: { galleristCutEnabled: false },
    select: { id: true },
  })
  try {
    expect((await load())?.originals.pct).toBe(0)
    expect((await putCut(owner, '40', 35, 'originals')).status()).toBe(409)
  } finally {
    await prisma.user.update({
      where: { id: fx.galleristId },
      data: { galleristCutEnabled: true },
      select: { id: true },
    })
  }
})

test('a change of gallerist resets both cuts, with a history row for each', async () => {
  const moved = await owner.post('/api/admin/managed-by', {
    data: { artistIds: [fx.managedId], galleristId: null },
  })
  expect(moved.status()).toBe(200)
  expect(await cutsOf(fx.managedId)).toEqual({
    galleristCutPct: null,
    galleristOriginalsCutPct: null,
  })
  expect((await historyRows('prints')).at(-1)).toMatchObject({
    galleristId: null,
    oldPct: 20,
    newPct: null,
  })
  expect((await historyRows('originals')).at(-1)).toMatchObject({
    galleristId: null,
    oldPct: 35,
    newPct: null,
  })
  const audit = await prisma.auditEvent.findFirstOrThrow({
    where: { action: 'artist.reassign', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
  })
  expect(detailsText(audit)).toContain('Cut 20% → no cut set')
  expect(detailsText(audit)).toContain('Originals cut 35% → no cut set')
})
