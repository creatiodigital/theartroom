import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

import { publicOrder } from '@/lib/exhibitions/publicOrder'
import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import { fixtures } from './fixtures'

/**
 * The order of the site's exhibitions (docs/exhibition-order): featured first in the owner's
 * order, the other current ones shuffled once a day, past ones last; and Admin › Exhibitions ›
 * Featured on the site. Its own four published exhibitions, deleted afterwards.
 */

test.describe('the order', () => {
  const work = (id: string, over: Partial<Parameters<typeof publicOrder>[0][number]> = {}) => ({
    id,
    status: 'current',
    featuredOrder: null as number | null,
    createdAt: new Date('2026-01-01'),
    ...over,
  })
  const many = Array.from({ length: 10 }, (_, i) => work(`exhibition-${i}`))
  const ids = (list: { id: string }[]) => list.map((e) => e.id)
  const noon = new Date('2026-12-11T12:00:00Z')

  test('featured first, in the owner’s order', () => {
    const list = [
      ...many,
      work('second', { featuredOrder: 2 }),
      work('first', { featuredOrder: 1 }),
    ]
    expect(ids(publicOrder(list, noon)).slice(0, 2)).toEqual(['first', 'second'])
  })

  test('the others: the same all day for everyone, another order the next day', () => {
    const today = ids(publicOrder(many, noon))
    // Whatever order the database gives them in.
    expect(ids(publicOrder([...many].reverse(), noon))).toEqual(today)
    expect([...today].sort()).toEqual(ids(many).sort())
    // The day is Madrid's (UTC+1 in December): it starts at 23:00 UTC.
    expect(ids(publicOrder(many, new Date('2026-12-10T23:00:01Z')))).toEqual(today)
    expect(ids(publicOrder(many, new Date('2026-12-11T22:59:59Z')))).toEqual(today)
    expect(ids(publicOrder(many, new Date('2026-12-11T23:00:01Z')))).not.toEqual(today)
  })

  test('past ones last, newest first, also when one was featured', () => {
    const list = [
      work('old', { status: 'past', createdAt: new Date('2024-01-01'), featuredOrder: 1 }),
      work('newer', { status: 'past', createdAt: new Date('2025-01-01') }),
      ...many,
    ]
    expect(ids(publicOrder(list, noon)).slice(-2)).toEqual(['newer', 'old'])
  })
})

test.describe('Featured on the site', () => {
  const RUN = Date.now()
  const BASE = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001'
  const API = '/api/admin/exhibitions/featured'
  const title = (n: number) => `E2E order ${RUN} ${n}`
  let made: string[] = []

  const send = (request: APIRequestContext, data: unknown, origin = BASE) =>
    request.post(API, { headers: { origin }, data })

  /** This run's places, in order (others may be featured on dev too). */
  const places = async () =>
    (
      await prisma.exhibition.findMany({
        where: { id: { in: made }, featuredOrder: { not: null } },
        orderBy: { featuredOrder: 'asc' },
        select: { id: true },
      })
    ).map((e) => made.indexOf(e.id))

  const noGaps = async () => {
    const all = await prisma.exhibition.findMany({
      where: { featuredOrder: { not: null } },
      orderBy: { featuredOrder: 'asc' },
      select: { featuredOrder: true },
    })
    expect(all.map((e) => e.featuredOrder)).toEqual(all.map((_, i) => i + 1))
  }

  const featuredRows = (page: Page) =>
    page
      .locator('[data-featured-row]')
      .filter({ hasText: `E2E order ${RUN}` })
      .allInnerTexts()

  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    const artist = await prisma.user.findFirstOrThrow({
      where: { handler: fixtures.artistSlug },
      select: { id: true, handler: true },
    })
    for (let n = 0; n < 4; n += 1) {
      const { id } = await prisma.exhibition.create({
        data: {
          userId: artist.id,
          handler: artist.handler,
          mainTitle: title(n),
          url: `e2e-order-${RUN}-${n}`,
          spaceId: 'paris',
          status: 'current',
          // The last one stays a draft.
          published: n < 3,
        },
      })
      made.push(id)
    }
  })

  test.afterAll(async () => {
    await prisma.exhibition.deleteMany({ where: { id: { in: made } } })
    made = []
  })

  for (const [who, storageState] of [
    ['an artist', 'e2e/.auth/artist.json'],
    ['a visitor', { cookies: [], origins: [] }],
  ] as const) {
    test.describe(who, () => {
      test.use({ storageState: storageState as string })
      test(`${who} can’t feature`, async ({ request }) => {
        const res = await send(request, { action: 'feature', id: made[0] })
        expect([401, 403]).toContain(res.status())
        expect(await places()).toEqual([])
      })
    })
  }

  test.describe('an admin', () => {
    test.use({ storageState: 'e2e/.auth/admin.json' })

    test.beforeEach(async ({ page }) => {
      await seedCookieConsent(page)
    })

    test('only a published, current exhibition; never from another site', async ({ request }) => {
      expect((await send(request, { action: 'feature', id: made[3] })).status()).toBe(409)
      expect((await send(request, { action: 'feature', id: 'nothing' })).status()).toBe(404)
      expect((await send(request, { action: 'sort' })).status()).toBe(400)
      const evil = await send(request, { action: 'feature', id: made[0] }, 'https://evil.example')
      expect(evil.status()).toBe(403)
      expect(await places()).toEqual([])
    })

    test('features from the ⋮ menu, reorders with the keyboard, and stops', async ({ page }) => {
      test.setTimeout(90_000)
      await page.goto('/admin/exhibitions')
      const card = page.getByRole('region', { name: 'Featured on the site' })
      await expect(card).toBeVisible({ timeout: 20_000 })

      const menuOf = (n: number) => page.getByRole('button', { name: `Actions for ${title(n)}` })
      await menuOf(3).click()
      await expect(page.getByRole('menuitem', { name: /^Feature on the site/ })).toContainText(
        'Publish it first',
      )
      await page.keyboard.press('Escape')

      const edited = await prisma.exhibition.findUniqueOrThrow({ where: { id: made[0] } })
      for (const n of [0, 1, 2]) {
        await menuOf(n).click()
        await page.getByRole('menuitem', { name: 'Feature on the site' }).click()
        await expect(card.getByText(title(n), { exact: true })).toBeVisible()
        await expect(page.getByText('Saved.')).toBeVisible()
      }
      expect(await places()).toEqual([0, 1, 2])
      // Featuring isn't an edit of the exhibition.
      const after = await prisma.exhibition.findUniqueOrThrow({ where: { id: made[0] } })
      expect(after.updatedAt).toEqual(edited.updatedAt)
      const row = page.getByRole('row').filter({ hasText: title(1) })
      await expect(row.getByText('Featured', { exact: true })).toBeVisible()

      const handle = card.getByRole('button', { name: `Reorder ${title(2)}` })
      await handle.focus()
      await page.keyboard.press('Space')
      await page.waitForTimeout(300)
      await page.keyboard.press('ArrowUp')
      await page.waitForTimeout(300)
      await page.keyboard.press('Space')
      await expect.poll(places).toEqual([0, 2, 1])
      await page.reload()
      await expect.poll(async () => (await featuredRows(page)).length).toBe(3)
      const shown = await featuredRows(page)
      expect(shown.map((text) => [0, 1, 2].find((n) => text.includes(title(n))))).toEqual([0, 2, 1])

      // The Exhibitions page: these lead, in this order.
      await page.goto('/exhibitions')
      const listed = await page
        .getByRole('heading', { level: 3 })
        .or(page.getByRole('heading', { level: 2 }))
        .allInnerTexts()
      const at = (n: number) => listed.findIndex((text) => text.includes(title(n)))
      expect(at(0)).toBeGreaterThanOrEqual(0)
      expect(at(2)).toBeGreaterThan(at(0))
      expect(at(1)).toBeGreaterThan(at(2))

      await page.goto('/admin/exhibitions')
      await card.getByRole('button', { name: `Stop featuring ${title(0)}` }).click()
      await expect.poll(places).toEqual([2, 1])
      await noGaps()
    })

    test('a stale list is refused; unpublishing and deleting close the gap', async ({
      request,
    }) => {
      const stale = await send(request, { action: 'order', ids: [made[1], made[2], made[0]] })
      expect(stale.status()).toBe(409)
      expect(await places()).toEqual([2, 1])

      const hidden = await request.put(`/api/exhibitions/${made[2]}`, {
        data: { published: false },
      })
      expect(hidden.status()).toBe(200)
      expect(await places()).toEqual([1])
      await noGaps()

      expect((await send(request, { action: 'unfeature', id: made[1] })).status()).toBe(200)
      expect(await places()).toEqual([])
      const logged = await prisma.auditEvent.findMany({
        where: { recordId: { in: made } },
        select: { action: true },
      })
      expect(logged.map((e) => e.action)).toContain('exhibition.feature')
      expect(logged.map((e) => e.action)).toContain('exhibition.unfeature')
    })
  })
})
