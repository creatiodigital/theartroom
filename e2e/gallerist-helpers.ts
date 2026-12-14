import { randomUUID } from 'node:crypto'

import type { APIRequestContext, Browser } from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'
import { deleteFromR2, deletePrivateR2Key } from '@/lib/r2'

import { signInThroughUi } from './auth-helpers'
import { deleteSales } from './unique-sale-helpers'

/**
 * Throwaway gallerist fixtures (docs/gallerists): a gallerist with a known password, one artist
 * she manages, one she doesn't, an exhibition and an artwork each — and a signed-in API context
 * as her. `teardownGalleristFixture` removes all of it, with everything it wrote in the audit log,
 * every editing lock on its records, the files it put in the private bucket and its upload links.
 */

export type GalleristFixture = {
  tag: string
  galleristId: string
  galleristEmail: string
  password: string
  managedId: string
  outsideId: string
  managedExhibitionId: string
  outsideExhibitionId: string
  managedArtworkId: string
  outsideArtworkId: string
  /** Artists the run created through the API, removed too. */
  createdArtistIds: string[]
}

async function makeUser(tag: string, role: string, extra: Record<string, unknown> = {}) {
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

export async function makeExhibition(userId: string, handler: string, slug: string) {
  return prisma.exhibition.create({
    data: {
      userId,
      handler,
      mainTitle: `E2E ${slug}`,
      url: `e2e-${slug}`,
      spaceId: 'paris',
      status: 'current',
    },
    select: { id: true },
  })
}

async function makeArtwork(userId: string, slug: string) {
  return prisma.artwork.create({
    data: {
      userId,
      name: `E2E ${slug}`,
      slug: `e2e-${slug}`,
      title: `E2E ${slug}`,
      // An original on file: its address must never reach a gallerist.
      originalImageUrl: `https://example.invalid/e2e-${slug}.tif`,
      originalWidth: 4000,
      originalHeight: 3000,
    },
    select: { id: true },
  })
}

export async function setupGalleristFixture(): Promise<GalleristFixture> {
  const tag = `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
  const password = `Gallerist-${tag}-9!`
  const gallerist = await makeUser(tag, 'gallerist', {
    galleristStatus: 'active',
    galleristSince: new Date(),
    // Gets a cut (docs/gallerist-cut, the cut switch; off for a new gallerist).
    galleristCutEnabled: true,
    password: await bcrypt.hash(password, 10),
  })
  const managed = await makeUser(tag, 'managed', {
    managedById: gallerist.id,
    managedSince: new Date(),
  })
  const outside = await makeUser(tag, 'outside')
  const [managedExhibition, outsideExhibition, managedArtwork, outsideArtwork] = await Promise.all([
    makeExhibition(managed.id, `e2e-managed-${tag}`, `managed-show-${tag}`),
    makeExhibition(outside.id, `e2e-outside-${tag}`, `outside-show-${tag}`),
    makeArtwork(managed.id, `managed-work-${tag}`),
    makeArtwork(outside.id, `outside-work-${tag}`),
  ])
  return {
    tag,
    galleristId: gallerist.id,
    galleristEmail: gallerist.email as string,
    password,
    managedId: managed.id,
    outsideId: outside.id,
    managedExhibitionId: managedExhibition.id,
    outsideExhibitionId: outsideExhibition.id,
    managedArtworkId: managedArtwork.id,
    outsideArtworkId: outsideArtwork.id,
    createdArtistIds: [],
  }
}

/** Best-effort: logs, never throws (runs in afterAll). */
export async function teardownGalleristFixture(fx: GalleristFixture | undefined) {
  if (!fx) return
  const userIds = [fx.galleristId, fx.managedId, fx.outsideId, ...fx.createdArtistIds]
  try {
    // docs/gallerist-cut: orders on its artists or carrying its cuts, with any statements first
    // (they hold on to the orders and the gallerist).
    const orderIds = (
      await prisma.printOrder.findMany({
        where: {
          OR: [
            { artistUserId: { in: userIds } },
            { galleristUserId: { in: userIds } },
            { items: { some: { artistUserId: { in: userIds } } } },
            { items: { some: { galleristUserId: { in: userIds } } } },
          ],
        },
        select: { id: true },
      })
    ).map((o) => o.id)
    await prisma.galleristStatementLine.deleteMany({
      where: {
        OR: [
          { statement: { galleristId: { in: userIds } } },
          { orderId: { in: orderIds } },
          { orderItem: { orderId: { in: orderIds } } },
        ],
      },
    })
    await prisma.galleristStatement.deleteMany({ where: { galleristId: { in: userIds } } })
    await prisma.printOrder.deleteMany({ where: { id: { in: orderIds } } })
    const exhibitionIds = (
      await prisma.exhibition.findMany({ where: { userId: { in: userIds } }, select: { id: true } })
    ).map((e) => e.id)
    const artworkIds = (
      await prisma.artwork.findMany({ where: { userId: { in: userIds } }, select: { id: true } })
    ).map((a) => a.id)
    // G3: the editing locks on its records, whoever held them (the admin too).
    await prisma.editLock.deleteMany({
      where: {
        OR: [
          { holderId: { in: userIds } },
          { recordId: { in: [...userIds, ...exhibitionIds, ...artworkIds] } },
        ],
      },
    })
    await prisma.auditEvent.deleteMany({
      where: {
        OR: [
          { actorId: { in: userIds } },
          { recordId: { in: [...userIds, ...exhibitionIds, ...artworkIds] } },
        ],
      },
    })
    // G4, G5: what the run uploaded to the private bucket (raw scans, masters), the web images
    // made from those masters, and its upload links.
    const stored = await prisma.artwork.findMany({
      where: {
        userId: { in: userIds },
        OR: [{ rawModelKey: { not: null } }, { originalKey: { not: null } }],
      },
      select: { rawModelKey: true, originalKey: true, imageUrl: true },
    })
    for (const { rawModelKey, originalKey, imageUrl } of stored) {
      for (const key of [rawModelKey, originalKey]) {
        if (key) await deletePrivateR2Key(key).catch(() => {})
      }
      if (originalKey && imageUrl) await deleteFromR2(imageUrl).catch(() => {})
    }
    await prisma.originalUploadLink.deleteMany({ where: { artworkId: { in: artworkIds } } })
    // docs/unique-sales UQ9: a sale holds on to its piece, its artist and its gallerist.
    await deleteSales(artworkIds)
    await prisma.exhibition.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.artwork.deleteMany({ where: { userId: { in: userIds } } })
    // Managed artists first: they point at the gallerist.
    await prisma.user.deleteMany({
      where: { id: { in: userIds.filter((id) => id !== fx.galleristId) } },
    })
    await prisma.user.deleteMany({ where: { id: fx.galleristId } })
  } catch (error) {
    console.warn('[gallerist fixture] cleanup failed:', error)
  }
}

/** A fresh browser context signed in as the fixture's gallerist; its `request` is the API. */
export async function signInAsGallerist(
  browser: Browser,
  baseURL: string,
  fx: GalleristFixture,
): Promise<{ request: APIRequestContext; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await signInThroughUi(page, { email: fx.galleristEmail, password: fx.password })
  return { request: context.request, close: () => context.close() }
}

/** The admin's API, from the session globalSetup saved. */
export async function adminApi(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })
  return { request: context.request, close: () => context.close() }
}

export const viewAs = (api: APIRequestContext, userId: string) =>
  api.post('/api/admin/impersonation', { data: { userId } })
export const stopViewingAs = (api: APIRequestContext) => api.delete('/api/admin/impersonation')
