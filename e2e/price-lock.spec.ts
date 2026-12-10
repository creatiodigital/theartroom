import { test, expect } from '@playwright/test'

import prisma from '@/lib/prisma'

import { fixtures } from './fixtures'

/**
 * docs/price-lock (P1, P4): once a work is on sale, its price and open vs limited are final for
 * the artist. The admin (and a gallerist) still change them, and every change is in the audit log.
 * Only the admin deletes a work on sale, or unblocks it.
 *
 * Talks to the routes directly, as the artist and as the admin. The limited sizes' own lock is in
 * limited-variant-save.spec.ts. No WebGL.
 */

const PRICE = 20000

async function createOpenWork(onSale: boolean) {
  const owner = await prisma.user.findUniqueOrThrow({
    where: { handler: fixtures.artistSlug },
    select: { id: true },
  })
  const stamp = `${Date.now()}-${Math.round(Math.random() * 1e6)}`
  return prisma.artwork.create({
    data: {
      userId: owner.id,
      name: 'E2E Price Lock',
      title: 'E2E Price Lock',
      slug: `e2e-price-lock-${stamp}`,
      editionType: 'open',
      printEnabled: true,
      printPriceCents: PRICE,
      editionLocked: onSale,
    },
    select: { id: true },
  })
}

async function cleanUp(artworkId: string) {
  await prisma.auditEvent.deleteMany({ where: { recordId: artworkId } })
  await prisma.artwork.deleteMany({ where: { id: artworkId } })
}

const priceOf = async (id: string) =>
  (await prisma.artwork.findUnique({ where: { id }, select: { printPriceCents: true } }))
    ?.printPriceCents

test.describe('as the artist', () => {
  test.use({ storageState: 'e2e/.auth/artist.json' })

  test('before it is on sale, the price changes and the change is logged', async ({ request }) => {
    const work = await createOpenWork(false)
    try {
      const res = await request.put(`/api/artworks/${work.id}`, {
        data: { editionType: 'open', printEnabled: true, printPriceCents: 25000 },
      })
      expect(res.status(), await res.text()).toBe(200)
      expect(await priceOf(work.id)).toBe(25000)

      const logged = await prisma.auditEvent.findMany({
        where: { recordId: work.id, action: 'artwork.price' },
        select: { actorRole: true, details: true },
      })
      expect(logged).toEqual([{ actorRole: 'artist', details: { price: '€200.00 → €250.00' } }])
    } finally {
      await cleanUp(work.id)
    }
  })

  test('on sale, a new price is refused and the same price saves', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const refused = await request.put(`/api/artworks/${work.id}`, {
        data: { editionType: 'open', printEnabled: true, printPriceCents: 25000 },
      })
      expect(refused.status()).toBe(409)
      expect(((await refused.json()) as { error: string }).error).toMatch(
        /only The Art Room can change its price/,
      )
      expect(await priceOf(work.id)).toBe(PRICE)

      // Every save sends the price: the unchanged amount is not a change.
      const same = await request.put(`/api/artworks/${work.id}`, {
        data: { editionType: 'open', printEnabled: true, printPriceCents: PRICE },
      })
      expect(same.status(), await same.text()).toBe(200)
    } finally {
      await cleanUp(work.id)
    }
  })

  test('on sale, open vs limited is final', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const res = await request.put(`/api/artworks/${work.id}`, {
        data: { editionType: 'limited', printEnabled: true, printPriceCents: PRICE },
      })
      expect(res.status()).toBe(409)
      expect(((await res.json()) as { error: string }).error).toMatch(/between open and limited/)
      const after = await prisma.artwork.findUnique({
        where: { id: work.id },
        select: { editionType: true },
      })
      expect(after?.editionType).toBe('open')
    } finally {
      await cleanUp(work.id)
    }
  })

  test('a work on sale is neither deleted nor unblocked by its artist', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const deleted = await request.delete(`/api/artworks/${work.id}`)
      expect(deleted.status()).toBe(409)
      expect(((await deleted.json()) as { error: string }).error).toMatch(
        /only The Art Room can delete it/,
      )

      const unblocked = await request.post(`/api/artworks/${work.id}/unblock-edition`)
      expect(unblocked.status()).toBe(403)

      const after = await prisma.artwork.findUnique({
        where: { id: work.id },
        select: { editionLocked: true },
      })
      expect(after?.editionLocked).toBe(true)
    } finally {
      await cleanUp(work.id)
    }
  })

  test('a limited size the admin unblocked goes back on sale from its artist (Q-P6)', async ({
    request,
  }) => {
    const work = await createOpenWork(false)
    try {
      await prisma.artwork.update({ where: { id: work.id }, data: { editionType: 'limited' } })
      const size = await prisma.limitedVariant.create({
        data: {
          artworkId: work.id,
          name: 'E2E Small',
          paperId: 'hahnemuhle-german-etching',
          printTypeId: 'giclee',
          widthCm: 36,
          heightCm: 24.2,
          editionSize: 25,
          priceCents: 44400,
          published: true,
          blocked: false,
          order: 0,
        },
        select: { id: true },
      })
      const res = await request.post(`/api/artworks/${work.id}/variants/${size.id}/block`)
      expect(res.status(), await res.text()).toBe(200)
      const after = await prisma.artwork.findUnique({
        where: { id: work.id },
        select: { editionLocked: true, limitedVariants: { select: { blocked: true } } },
      })
      expect(after).toEqual({ editionLocked: true, limitedVariants: [{ blocked: true }] })
    } finally {
      await cleanUp(work.id)
    }
  })
})

test.describe('as the admin', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' })

  test('changes the price of a work on sale, and it is logged', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const res = await request.put(`/api/artworks/${work.id}`, {
        data: { editionType: 'open', printEnabled: true, printPriceCents: 125000 },
      })
      expect(res.status(), await res.text()).toBe(200)
      expect(await priceOf(work.id)).toBe(125000)

      const logged = await prisma.auditEvent.findMany({
        where: { recordId: work.id, action: 'artwork.price' },
        select: { actorRole: true, details: true },
      })
      expect(logged).toEqual([{ actorRole: 'admin', details: { price: '€200.00 → €1,250.00' } }])
    } finally {
      await cleanUp(work.id)
    }
  })

  test('unblocks a work on sale, and it is logged', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const res = await request.post(`/api/artworks/${work.id}/unblock-edition`)
      expect(res.status(), await res.text()).toBe(200)
      const after = await prisma.artwork.findUnique({
        where: { id: work.id },
        select: { editionLocked: true },
      })
      expect(after?.editionLocked).toBe(false)

      const logged = await prisma.auditEvent.findMany({
        where: { recordId: work.id, action: 'artwork.unblock' },
        select: { details: true },
      })
      expect(logged).toEqual([{ details: { what: 'Open edition' } }])
    } finally {
      await cleanUp(work.id)
    }
  })

  test('deletes a work on sale', async ({ request }) => {
    const work = await createOpenWork(true)
    try {
      const res = await request.delete(`/api/artworks/${work.id}`)
      expect(res.status(), await res.text()).toBe(200)
      expect(await prisma.artwork.findUnique({ where: { id: work.id } })).toBeNull()
    } finally {
      await cleanUp(work.id)
    }
  })
})
