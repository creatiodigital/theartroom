import { expect, test, type APIRequestContext } from '@playwright/test'

import { loadCutPanel } from '@/lib/galleristCut/panel'
import { madridYearMonth } from '@/lib/galleristCut/panelView'
import prisma from '@/lib/prisma'

import { deleteCutOrders, markLineDone, placeCutOrder } from './gallerist-cut-helpers'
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
 * docs/gallerist-cut GC2: the cuts panel and a cut change. Only the admin changes a cut (a
 * gallerist, and the admin viewing as one, are refused); a change is validated, kept in the
 * history and the audit log, and never written over a change made meanwhile. The panel's money is
 * the lines' STORED cuts, counted only when the order is Done (the artist's Sales rows), by the
 * year it was Done; a move leaves the gallerist the cuts they earned.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let admin: APIRequestContext
let gallerist: APIRequestContext
let adminId: string
const closers: (() => Promise<void>)[] = []
const orderIds: string[] = []

const putCut = (api: APIRequestContext, artistId: string, pct: unknown, was?: number | null) =>
  api.put(`/api/admin/gallerist-cuts/${artistId}`, {
    data: was === undefined ? { pct } : { pct, was },
  })

const cutOf = async (artistId: string) =>
  (
    await prisma.user.findUniqueOrThrow({
      where: { id: artistId },
      select: { galleristCutPct: true },
    })
  ).galleristCutPct

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  fx = await setupGalleristFixture()
  const asAdmin = await adminApi(browser, baseURL)
  const asGallerist = await signInAsGallerist(browser, baseURL, fx)
  admin = asAdmin.request
  gallerist = asGallerist.request
  closers.push(asAdmin.close, asGallerist.close)
  adminId = (
    await prisma.user.findFirstOrThrow({
      where: { email: process.env.E2E_ADMIN_EMAIL as string },
      select: { id: true },
    })
  ).id
})

test.afterAll(async () => {
  try {
    await stopViewingAs(admin)
  } catch {
    // Not viewing as anyone.
  }
  for (const close of closers) await close()
  await deleteCutOrders(orderIds, [fx?.galleristId].filter(Boolean) as string[])
  await teardownGalleristFixture(fx)
})

test('only the admin changes a cut: a gallerist, and the admin viewing as one, are refused', async () => {
  expect((await putCut(gallerist, fx.managedId, '50')).status()).toBe(403)
  // The panel isn't served to a gallerist.
  const page = await gallerist.get('/admin/gallerists', { maxRedirects: 0 })
  expect(page.status()).not.toBe(200)

  expect((await viewAs(admin, fx.galleristId)).status()).toBe(204)
  expect((await putCut(admin, fx.managedId, '50')).status()).toBe(403)
  expect((await stopViewingAs(admin)).ok()).toBe(true)

  expect(await cutOf(fx.managedId)).toBeNull()
  expect(await prisma.galleristCutChange.count({ where: { artistId: fx.managedId } })).toBe(0)
})

test('a cut change: checked, kept in the history and the audit log, never over a change made meanwhile', async () => {
  for (const bad of ['120', '-1', '12.55', 'abc', '']) {
    const refused = await putCut(admin, fx.managedId, bad, null)
    expect(refused.status()).toBe(400)
    expect(await refused.json()).toEqual({ error: 'Enter a percentage from 0 to 100.' })
  }
  // The admin saw 30%; it is "no cut set": refused, nothing written.
  expect((await putCut(admin, fx.managedId, '25', 30)).status()).toBe(409)
  expect(await cutOf(fx.managedId)).toBeNull()

  const set = await putCut(admin, fx.managedId, '25', null)
  expect(set.status()).toBe(200)
  expect(await set.json()).toEqual({ pct: 25, changed: true })
  const artist = await prisma.user.findUniqueOrThrow({
    where: { id: fx.managedId },
    select: { galleristCutPct: true, galleristCutChangedById: true, galleristCutChangedAt: true },
  })
  expect(artist.galleristCutPct).toBe(25)
  expect(artist.galleristCutChangedById).toBe(adminId)
  expect(artist.galleristCutChangedAt).not.toBeNull()

  const history = await prisma.galleristCutChange.findMany({ where: { artistId: fx.managedId } })
  expect(history).toHaveLength(1)
  expect(history[0]).toMatchObject({
    galleristId: fx.galleristId,
    oldPct: null,
    newPct: 25,
    byId: adminId,
  })
  const audit = await prisma.auditEvent.findFirst({
    where: { action: 'artist.cut', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
    select: { actorId: true, recordType: true, details: true },
  })
  expect(audit?.actorId).toBe(adminId)
  expect(audit?.recordType).toBe('artist')
  expect(audit?.details).toMatchObject({ cut: 'no cut set → 25%' })

  // The same value again changes nothing and writes nothing.
  const same = await putCut(admin, fx.managedId, '25', 25)
  expect(await same.json()).toEqual({ pct: 25, changed: false })
  expect(await prisma.galleristCutChange.count({ where: { artistId: fx.managedId } })).toBe(1)

  // One decimal, with a comma too.
  expect((await putCut(admin, fx.managedId, '12,5', 25)).status()).toBe(200)
  expect(await cutOf(fx.managedId)).toBe(12.5)
  const last = await prisma.auditEvent.findFirst({
    where: { action: 'artist.cut', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
    select: { details: true },
  })
  expect(last?.details).toMatchObject({ cut: '25% → 12.5%' })

  // An artist The Art Room manages has no cut to set.
  expect((await putCut(admin, fx.outsideId, '10', null)).status()).toBe(409)
  expect(await cutOf(fx.outsideId)).toBeNull()
})

test('the panel counts the stored cuts of Done orders only, by the year they were Done', async () => {
  const thisYear = madridYearMonth(new Date()).year
  const midYear = (year: number) => new Date(Date.UTC(year, 5, 15, 12))
  const line = { artworkId: fx.managedArtworkId, artistUserId: fx.managedId }

  await prisma.user.update({ where: { id: fx.managedId }, data: { galleristCutPct: 20 } })
  const done = await placeCutOrder([{ ...line, galleryCents: 6000 }]) // cut €12.00
  const open = await placeCutOrder([{ ...line, galleryCents: 5000 }]) // not Done yet
  const reversed = await placeCutOrder([{ ...line, galleryCents: 4000 }])
  const refunded = await placeCutOrder([{ ...line, galleryCents: 3000 }])
  const lastYear = await placeCutOrder([{ ...line, galleryCents: 2000 }]) // cut €4.00
  orderIds.push(done.orderId, open.orderId, reversed.orderId, refunded.orderId, lastYear.orderId)

  await markLineDone(done.orderId, done.itemIds[0], midYear(thisYear))
  await markLineDone(reversed.orderId, reversed.itemIds[0], midYear(thisYear))
  await prisma.printOrderItem.update({
    where: { id: reversed.itemIds[0] },
    data: { transferStatus: 'reversed' },
  })
  await markLineDone(refunded.orderId, refunded.itemIds[0], midYear(thisYear))
  await prisma.printOrder.update({
    where: { id: refunded.orderId },
    data: { paymentStatus: 'refunded' },
  })
  await markLineDone(lastYear.orderId, lastYear.itemIds[0], midYear(thisYear - 1))

  // A new % after payment never changes what was stored.
  await prisma.user.update({ where: { id: fx.managedId }, data: { galleristCutPct: 50 } })

  const rowOf = async (year: number) => {
    const panel = await loadCutPanel(adminId, year)
    const group = panel.groups.find((g) => g.gallerist.id === fx.galleristId)
    return { panel, group, artist: group?.artists.find((a) => a.id === fx.managedId) }
  }

  const now = await rowOf(thisYear)
  expect(now.artist).toMatchObject({ current: true, pct: 50 })
  expect(now.artist?.totals).toEqual({
    prints: 1,
    originals: 0,
    commission: [{ currency: 'eur', cents: 6000 }],
    got: [{ currency: 'eur', cents: 1200 }],
    kept: [{ currency: 'eur', cents: 4800 }],
  })
  expect(now.group?.totals).toEqual(now.artist?.totals)
  // An artist The Art Room manages never appears under a gallerist.
  expect(now.group?.artists.some((a) => a.id === fx.outsideId)).toBe(false)
  expect(now.panel.years).toContain(thisYear - 1)

  const before = await rowOf(thisYear - 1)
  expect(before.artist?.totals).toMatchObject({
    prints: 1,
    got: [{ currency: 'eur', cents: 400 }],
  })

  // Moved back to The Art Room: the gallerist keeps the cuts they earned, as a past artist.
  await prisma.user.update({
    where: { id: fx.managedId },
    data: { managedById: null, galleristCutPct: null },
  })
  const moved = await rowOf(thisYear)
  expect(moved.artist).toMatchObject({ current: false, nowWith: 'you' })
  expect(moved.artist?.totals.got).toEqual([{ currency: 'eur', cents: 1200 }])
  expect(moved.group?.withoutCut).toBe(0)
  await prisma.user.update({ where: { id: fx.managedId }, data: { managedById: fx.galleristId } })
})
