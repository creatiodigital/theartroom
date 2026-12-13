import { expect, test, type APIRequestContext } from '@playwright/test'

import prisma from '@/lib/prisma'

import { deleteCutOrders, placeCutOrder } from './gallerist-cut-helpers'
import {
  adminApi,
  setupGalleristFixture,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerist-cut GC1: when the buyer pays, every sold line stores its gallerist, the % and
 * the amount (decision 9), from the artist's gallerist and cut at that moment; nothing for an
 * artist The Art Room manages, an artist with no cut set, or a gallerist's own artwork. Changing
 * the % or moving the artist afterwards never changes a line already paid, and a move resets the
 * artist's cut to "no cut set" (decision 11), with a history row.
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
const orderIds: string[] = []
let ownArtworkId: string
let admin: APIRequestContext
let closeAdmin: (() => Promise<void>) | null = null

/** Assign / Move / Remove (Admin › Users › Managed by…, the gallerist pages): the same route. */
const managedBy = (artistIds: string[], galleristId: string | null) =>
  admin.post('/api/admin/managed-by', { data: { artistIds, galleristId } })

const lineOf = (id: string) =>
  prisma.printOrderItem.findUniqueOrThrow({
    where: { id },
    select: {
      galleryCents: true,
      galleristUserId: true,
      galleristCutPct: true,
      galleristCents: true,
    },
  })

const setCut = (artistId: string, pct: number | null) =>
  prisma.user.update({ where: { id: artistId }, data: { galleristCutPct: pct } })

test.beforeAll(async ({ browser }, testInfo) => {
  fx = await setupGalleristFixture()
  const asAdmin = await adminApi(browser, testInfo.project.use.baseURL ?? 'http://localhost:3001')
  admin = asAdmin.request
  closeAdmin = asAdmin.close
  // The gallerist's own artist account, with an artwork of its own.
  ownArtworkId = (
    await prisma.artwork.create({
      data: {
        userId: fx.galleristId,
        name: `E2E own ${fx.tag}`,
        slug: `e2e-own-${fx.tag}`,
        title: `E2E own ${fx.tag}`,
      },
      select: { id: true },
    })
  ).id
})

test.afterAll(async () => {
  await closeAdmin?.()
  await deleteCutOrders(orderIds, [fx?.galleristId].filter(Boolean) as string[])
  await teardownGalleristFixture(fx)
})

test('a line stores the gallerist, the % and the cut when the buyer pays; others store none', async () => {
  await setCut(fx.managedId, 20)
  const order = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 6003 },
    { artworkId: fx.outsideArtworkId, artistUserId: fx.outsideId, galleryCents: 5000 },
    { artworkId: ownArtworkId, artistUserId: fx.galleristId, galleryCents: 4000 },
  ])
  orderIds.push(order.orderId)
  const [managed, outside, own] = await Promise.all(order.itemIds.map(lineOf))

  // 20% of €60.03 = €12.006 → €12.01, half up.
  expect(managed).toEqual({
    galleryCents: 6003,
    galleristUserId: fx.galleristId,
    galleristCutPct: 20,
    galleristCents: 1201,
  })
  // An artist The Art Room manages: no cut.
  expect(outside).toMatchObject({
    galleristUserId: null,
    galleristCutPct: null,
    galleristCents: null,
  })
  // The gallerist's own artwork is an artist sale, never a cut.
  expect(own).toMatchObject({ galleristUserId: null, galleristCutPct: null, galleristCents: null })
  // The order header never carries a cut for a cart order.
  const header = await prisma.printOrder.findUniqueOrThrow({
    where: { id: order.orderId },
    select: { galleristUserId: true, galleristCents: true },
  })
  expect(header).toEqual({ galleristUserId: null, galleristCents: null })
})

test('no cut set means no cut; 0% set on purpose stores 0', async () => {
  await setCut(fx.managedId, null)
  const none = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 6000 },
  ])
  orderIds.push(none.orderId)
  expect(await lineOf(none.itemIds[0])).toMatchObject({
    galleristUserId: null,
    galleristCutPct: null,
    galleristCents: null,
  })

  await setCut(fx.managedId, 0)
  const zero = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 6000 },
  ])
  orderIds.push(zero.orderId)
  expect(await lineOf(zero.itemIds[0])).toMatchObject({
    galleristUserId: fx.galleristId,
    galleristCutPct: 0,
    galleristCents: 0,
  })
})

test('changing the % or moving the artist never changes a line already paid', async () => {
  await setCut(fx.managedId, 25)
  const paid = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 8000 },
  ])
  orderIds.push(paid.orderId)
  const before = await lineOf(paid.itemIds[0])
  expect(before).toMatchObject({ galleristCutPct: 25, galleristCents: 2000 })

  // A new %: only new sales get it.
  await setCut(fx.managedId, 40)
  expect(await lineOf(paid.itemIds[0])).toEqual(before)
  const later = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 8000 },
  ])
  orderIds.push(later.orderId)
  expect(await lineOf(later.itemIds[0])).toMatchObject({
    galleristCutPct: 40,
    galleristCents: 3200,
  })

  // The artist goes back to The Art Room: their cut resets, the paid lines keep theirs.
  const adminId = (
    await prisma.user.findFirstOrThrow({
      where: { email: process.env.E2E_ADMIN_EMAIL as string },
      select: { id: true },
    })
  ).id
  const moved = await managedBy([fx.managedId], null)
  expect(moved.status()).toBe(200)
  expect(await lineOf(paid.itemIds[0])).toEqual(before)
  expect(await lineOf(later.itemIds[0])).toMatchObject({
    galleristCutPct: 40,
    galleristCents: 3200,
  })

  const artist = await prisma.user.findUniqueOrThrow({
    where: { id: fx.managedId },
    select: { managedById: true, galleristCutPct: true, galleristCutChangedById: true },
  })
  expect(artist).toEqual({
    managedById: null,
    galleristCutPct: null,
    galleristCutChangedById: adminId,
  })
  const history = await prisma.galleristCutChange.findMany({
    where: { artistId: fx.managedId, kind: 'prints' },
    orderBy: { at: 'desc' },
    take: 1,
  })
  expect(history[0]).toMatchObject({ galleristId: null, oldPct: 40, newPct: null, byId: adminId })
  const audit = await prisma.auditEvent.findFirst({
    where: { action: 'artist.reassign', recordId: fx.managedId },
    orderBy: { createdAt: 'desc' },
    select: { details: true },
  })
  expect(audit?.details).toMatchObject({ cut: '40% → no cut set' })

  // A sale now carries no cut.
  const after = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 8000 },
  ])
  orderIds.push(after.orderId)
  expect(await lineOf(after.itemIds[0])).toMatchObject({
    galleristUserId: null,
    galleristCents: null,
  })

  // Assigned again: still no cut set until the admin sets one.
  expect((await managedBy([fx.managedId], fx.galleristId)).status()).toBe(200)
  expect(
    (
      await prisma.user.findUniqueOrThrow({
        where: { id: fx.managedId },
        select: { galleristCutPct: true },
      })
    ).galleristCutPct,
  ).toBeNull()
})
