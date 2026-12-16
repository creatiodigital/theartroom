import { expect, test, type BrowserContext } from '@playwright/test'

import { loadCutPanel } from '@/lib/galleristCut/panel'
import prisma from '@/lib/prisma'

import { deleteCutOrders, placeCutOrder } from './gallerist-cut-helpers'
import {
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'

/**
 * docs/gallerist-cut, the cut switch (owner, 2026-12-07): the admin turns a gallerist's cut on or
 * off at any time. Off: prints paid meanwhile store no cut, the panel reads 0%, and the
 * gallerist's dashboard shows nothing about sales. Back on: each artist's stored % counts again.
 * The gallerist's pages are read by the admin viewing as them ("sees exactly what they see").
 */

test.describe.configure({ mode: 'serial' })

let fx: GalleristFixture
let admin: BrowserContext
const orderIds: string[] = []

const turn = (enabled: unknown) =>
  admin.request.put(`/api/admin/gallerists/${fx.galleristId}/cut`, { data: { enabled } })

/** What a print of the managed artist paid now stores. */
async function storedCut() {
  const order = await placeCutOrder([
    { artworkId: fx.managedArtworkId, artistUserId: fx.managedId, galleryCents: 6000 },
  ])
  orderIds.push(order.orderId)
  return prisma.printOrderItem.findUniqueOrThrow({
    where: { id: order.itemIds[0] },
    select: { galleristUserId: true, galleristCutPct: true, galleristCents: true },
  })
}

const panelArtist = async () => {
  const panel = await loadCutPanel('e2e-viewer', new Date().getFullYear())
  const group = panel.groups.find((g) => g.gallerist.id === fx.galleristId)
  return { group, artist: group?.artists.find((a) => a.id === fx.managedId) }
}

test.beforeAll(async ({ browser }, testInfo) => {
  fx = await setupGalleristFixture()
  admin = await browser.newContext({
    baseURL: testInfo.project.use.baseURL ?? 'http://localhost:3001',
    storageState: 'e2e/.auth/admin.json',
  })
  await prisma.user.update({ where: { id: fx.managedId }, data: { galleristCutPct: 20 } })
})

test.afterAll(async () => {
  try {
    await stopViewingAs(admin.request)
  } catch {
    // Not viewing as anyone.
  }
  await admin?.close()
  await deleteCutOrders(orderIds, [fx?.galleristId].filter(Boolean) as string[])
  await teardownGalleristFixture(fx)
})

test('off: no cut on new sales, 0% on the panel, logged; back on: the stored cut again', async () => {
  expect(await storedCut()).toEqual({
    galleristUserId: fx.galleristId,
    galleristCutPct: 20,
    galleristCents: 1200,
  })

  expect((await turn('no')).status()).toBe(400)
  expect((await turn(false)).status()).toBe(200)
  expect(await storedCut()).toEqual({
    galleristUserId: null,
    galleristCutPct: null,
    galleristCents: null,
  })
  const off = await panelArtist()
  expect(off.group).toMatchObject({ withoutCut: 0, gallerist: { cutEnabled: false } })
  expect(off.artist).toMatchObject({ pct: 0, since: null, wasPct: null })
  // A cut can't be changed while it's off.
  const refused = await admin.request.put(`/api/admin/gallerist-cuts/${fx.managedId}`, {
    data: { pct: '30', was: 20 },
  })
  expect(refused.status()).toBe(409)

  const audit = await prisma.auditEvent.findFirst({
    where: { action: 'gallerist.cut-switch', recordId: fx.galleristId },
    orderBy: { createdAt: 'desc' },
    select: { details: true },
  })
  expect(audit?.details).toEqual({ cutEnabled: false })

  expect((await turn(true)).status()).toBe(200)
  expect((await panelArtist()).artist?.pct).toBe(20)
  expect((await storedCut()).galleristCents).toBe(1200)
})

test('the gallerist: nothing about sales while it’s off, and never the switch', async () => {
  const page = await admin.newPage()
  const salesLink = page.getByRole('link', { name: 'Sales', exact: true })

  // On: the menu, the Home card and the page.
  expect((await viewAs(admin.request, fx.galleristId)).status()).toBe(204)
  // As them, the switch is refused.
  expect((await turn(false)).status()).toBe(403)
  await page.goto('/gallerist/sales')
  await expect(page.getByRole('heading', { name: 'Sales', level: 1 })).toBeVisible()
  await expect(salesLink).toBeVisible()
  expect((await stopViewingAs(admin.request)).ok()).toBe(true)

  expect((await turn(false)).status()).toBe(200)
  expect((await viewAs(admin.request, fx.galleristId)).status()).toBe(204)
  await page.goto('/gallerist/sales')
  await expect(page).toHaveURL(/\/gallerist$/)
  await expect(page.getByText('Your artists and their exhibitions.')).toBeVisible()
  await expect(salesLink).toHaveCount(0)
  // "on sale", "for sale" and "off sale" are a work's state (docs/price-lock, docs/unique-sales), not the
  // gallerist's sales.
  await expect(page.locator('body')).not.toContainText(/(?<!on |for |off )\bsales?\b|\bcut\b/i, {
    useInnerText: true,
  })

  await page.goto('/gallerist/permissions')
  await expect(page.getByRole('heading', { name: 'What gallerists can do' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText(
    /(?<!on |for |off )\bsales?\b|\bcut\b|earnings|buyers/i,
    {
      useInnerText: true,
    },
  )
  expect((await stopViewingAs(admin.request)).ok()).toBe(true)
})
