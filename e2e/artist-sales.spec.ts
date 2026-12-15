import { test, expect } from '@playwright/test'

import { listArtistSales, type ArtistSaleRow } from '@/lib/artistSales/listArtistSales'
import { salesToCsv } from '@/lib/artistSales/salesView'
import prisma from '@/lib/prisma'

import { getArtistCredentials } from './auth-helpers'

/**
 * The studio's Print sales (docs/artist-sales/README.md, S1). Rows are seeded straight into the
 * database (no Stripe: the page only reads what the orders recorded) for the e2e artist and for a
 * throwaway second artist, then removed.
 *
 * Shown: the artist's own print lines that were delivered and paid. Never shown: other artists'
 * lines, unpaid / reversed / refunded lines, off-platform copies, unique pieces, and
 * nothing about the buyer.
 */

const tag = `${Date.now().toString(36)}${Math.round(Math.random() * 1e6).toString(36)}`
const DAY = 86_400_000
const deliveredAt = new Date(Date.now() - 20 * DAY)
const paidAt = new Date(Date.now() - 6 * DAY)

// Every amount is distinct, so a row is told apart by what it earned.
const EARNED = {
  open: 10600,
  limited: 23600,
  manual: 7000,
  legacy: 9000,
  otherArtist: 12000,
  unpaid: 1111,
  reversed: 2222,
  refunded: 3333,
  reprinting: 4444,
  redelivered: 6666,
  legacyReversed: 5555,
  gift: 5000,
  unique: 70000,
} as const

const BUYER = {
  buyerEmail: `e2e-sales-buyer-${tag}@example.com`,
  buyerName: `Secret Buyer ${tag}`,
  shippingAddress: {
    line1: `1 Secret Street ${tag}`,
    city: 'Berlin',
    postalCode: '10115',
    country: 'DE',
  },
  country: 'DE',
}

const TITLES = {
  open: `E2E Sales Open ${tag}`,
  limited: `E2E Sales Limited ${tag}`,
  other: `E2E Sales Other Artist ${tag}`,
}

type Seed = {
  artistAId: string
  artistBId: string
  artworkIds: { open: string; limited: string; other: string }
  orderIds: string[]
  offPlatformOrderId: string | null
  uniqueSaleId: string | null
}

const seed: Seed = {
  artistAId: '',
  artistBId: '',
  artworkIds: { open: '', limited: '', other: '' },
  orderIds: [],
  offPlatformOrderId: null,
  uniqueSaleId: null,
}

async function seedSales(): Promise<void> {
  const { email } = getArtistCredentials()
  const artistA = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (!artistA) throw new Error('The e2e artist is not in the database.')
  seed.artistAId = artistA.id

  const artistB = await prisma.user.create({
    data: {
      name: 'E2E',
      lastName: `Sales ${tag}`,
      handler: `e2e-sales-${tag}`,
      biography: '',
      email: `e2e-sales-artist-${tag}@example.com`,
      userType: 'artist',
    },
    select: { id: true },
  })
  seed.artistBId = artistB.id

  const artwork = async (userId: string, title: string, editionType: 'open' | 'limited') =>
    (
      await prisma.artwork.create({
        data: {
          name: title,
          title,
          slug: `e2e-sales-${editionType}-${userId.slice(0, 6)}-${tag}`,
          userId,
          editionType,
        },
        select: { id: true },
      })
    ).id
  seed.artworkIds.open = await artwork(artistA.id, TITLES.open, 'open')
  seed.artworkIds.limited = await artwork(artistA.id, TITLES.limited, 'limited')
  seed.artworkIds.other = await artwork(artistB.id, TITLES.other, 'open')

  const variant = await prisma.limitedVariant.create({
    data: {
      artworkId: seed.artworkIds.limited,
      name: 'Small',
      paperId: 'hahnemuhle-german-etching',
      printTypeId: 'giclee',
      widthCm: 30,
      heightCm: 40,
      editionSize: 50,
      priceCents: 11800,
      published: true,
    },
    select: { id: true },
  })
  await prisma.editionNumber.createMany({
    data: [1, 29, 30].map((number) => ({ variantId: variant.id, number })),
  })

  let n = 0
  const order = async (data: {
    paymentStatus: string
    fulfillmentStatus: string | null
    shippedAt: Date | null
    artistCents?: number
    paidOutAt?: Date
    transferStatus?: string
  }) => {
    const created = await prisma.printOrder.create({
      data: {
        paymentIntentId: `pi_e2e_sales_${tag}_${n++}`,
        artworkId: seed.artworkIds.open,
        artistUserId: artistA.id,
        printConfig: {},
        currency: 'eur',
        totalCents: 0,
        artistCents: 0,
        galleryCents: 0,
        productionCents: 0,
        productionShippingCents: 0,
        customerVatCents: 0,
        ...BUYER,
        ...data,
      },
      select: { id: true },
    })
    seed.orderIds.push(created.id)
    return created.id
  }
  const item = (
    orderId: string,
    artworkId: string,
    artistUserId: string,
    artistCents: number,
    payout: { paidOutAt: Date | null; transferStatus: string | null },
    quantity = 1,
  ) =>
    prisma.printOrderItem.create({
      data: {
        orderId,
        artworkId,
        artistUserId,
        printConfig: {},
        quantity,
        productionCents: 0,
        galleryCents: 0,
        artistCents,
        ...payout,
      },
      select: { id: true },
    })

  const paid = { paidOutAt: paidAt, transferStatus: 'paid' }

  // A delivered cart with every kind of line.
  const delivered = await order({
    paymentStatus: 'succeeded',
    fulfillmentStatus: 'Complete',
    shippedAt: deliveredAt,
  })
  await item(delivered, seed.artworkIds.open, artistA.id, EARNED.open, paid)
  const limitedLine = await item(
    delivered,
    seed.artworkIds.limited,
    artistA.id,
    EARNED.limited,
    paid,
    2,
  )
  await prisma.editionNumber.updateMany({
    where: { variantId: variant.id, number: { in: [29, 30] } },
    data: { orderItemId: limitedLine.id, state: 'sold' },
  })
  // Paid by hand (markItemPaidManually), the launch path.
  await item(delivered, seed.artworkIds.open, artistA.id, EARNED.manual, {
    paidOutAt: paidAt,
    transferStatus: 'paid_manual',
  })
  await item(delivered, seed.artworkIds.other, artistB.id, EARNED.otherArtist, paid)
  await item(delivered, seed.artworkIds.open, artistA.id, EARNED.unpaid, {
    paidOutAt: null,
    transferStatus: null,
  })
  await item(delivered, seed.artworkIds.open, artistA.id, EARNED.reversed, {
    paidOutAt: paidAt,
    transferStatus: 'reversed',
  })

  // Refunded: never listed, even with a payout stamped.
  const refunded = await order({
    paymentStatus: 'refunded',
    fulfillmentStatus: 'Complete',
    shippedAt: deliveredAt,
  })
  await item(refunded, seed.artworkIds.open, artistA.id, EARNED.refunded, paid)

  // Paid, then sent for a replacement reprint (reorderForReprint clears shippedAt and keeps the
  // payout): the sale stands, with its first delivery date (the "Marked delivered" event).
  const delivered1 = (orderId: string, at: Date) =>
    prisma.printOrderEvent.create({
      data: { orderId, at, kind: 'admin_action', actor: 'admin:e2e', message: 'Marked delivered' },
    })
  const reprinting = await order({
    paymentStatus: 'succeeded',
    fulfillmentStatus: null,
    shippedAt: null,
  })
  await delivered1(reprinting, deliveredAt)
  await item(reprinting, seed.artworkIds.open, artistA.id, EARNED.reprinting, paid)
  // ...and once the replacement has arrived (a second delivery, later): still the first date.
  const later = new Date(paidAt.getTime() + 2 * DAY)
  const redelivered = await order({
    paymentStatus: 'succeeded',
    fulfillmentStatus: 'Complete',
    shippedAt: later,
  })
  await delivered1(redelivered, deliveredAt)
  await delivered1(redelivered, later)
  await item(redelivered, seed.artworkIds.open, artistA.id, EARNED.redelivered, paid)

  // Legacy single-print orders: the payout on the order itself.
  await order({
    paymentStatus: 'succeeded',
    fulfillmentStatus: 'Complete',
    shippedAt: deliveredAt,
    artistCents: EARNED.legacy,
    ...paid,
  })
  await order({
    paymentStatus: 'succeeded',
    fulfillmentStatus: 'Complete',
    shippedAt: deliveredAt,
    artistCents: EARNED.legacyReversed,
    paidOutAt: paidAt,
    transferStatus: 'reversed',
  })

  // A gallery gift of copy No. 1, delivered and paid: off-platform, never a sale here.
  const gift = await prisma.offPlatformOrder.create({
    data: {
      kind: 'gift',
      recipientName: `Gift Recipient ${tag}`,
      fulfillmentStatus: 'Complete',
      shippedAt: deliveredAt,
      artistCents: EARNED.gift,
      artistPaidAt: paidAt,
    },
    select: { id: true },
  })
  seed.offPlatformOrderId = gift.id
  await prisma.editionNumber.updateMany({
    where: { variantId: variant.id, number: 1 },
    data: { offPlatformOrderId: gift.id, offPlatformKind: 'gift', state: 'sold' },
  })

  // A unique piece, sold, delivered and paid: not part of Print sales.
  const unique = await prisma.uniqueSale.create({
    data: {
      ref: `E2E-SALES-${tag}`,
      artworkId: seed.artworkIds.open,
      artistUserId: seed.artistAId,
      piece: { title: TITLES.open, artistName: 'E2E Artist A', year: null, care: [] },
      status: 'artist_paid',
      buyerName: BUYER.buyerName,
      buyerEmail: BUYER.buyerEmail,
      priceCents: 100000,
      commissionPct: 30,
      commissionSource: 'general',
      artistCents: EARNED.unique,
      galleryCents: 30000,
      paidAt,
      deliveredAt,
      artistPaidAt: paidAt,
    },
    select: { id: true },
  })
  seed.uniqueSaleId = unique.id
}

async function removeSeed(): Promise<void> {
  if (process.env.E2E_KEEP_DATA === '1') return
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['orders', () => prisma.printOrder.deleteMany({ where: { id: { in: seed.orderIds } } })],
    ['unique sale', () => prisma.uniqueSale.deleteMany({ where: { id: seed.uniqueSaleId ?? '' } })],
    [
      'gift',
      () => prisma.offPlatformOrder.deleteMany({ where: { id: seed.offPlatformOrderId ?? '' } }),
    ],
    [
      'artworks',
      () =>
        prisma.artwork.deleteMany({
          where: { id: { in: Object.values(seed.artworkIds).filter(Boolean) } },
        }),
    ],
    ['artist', () => prisma.user.deleteMany({ where: { id: seed.artistBId || '' } })],
  ]
  for (const [what, step] of steps) {
    try {
      await step()
    } catch (err) {
      console.warn(`[e2e cleanup] artist sales ${what}:`, err instanceof Error ? err.message : err)
    }
  }
}

const seededRows = (rows: ArtistSaleRow[]) =>
  rows.filter((r) => Object.values(seed.artworkIds).includes(r.artworkId))

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await seedSales()
})

test.afterAll(async () => {
  await removeSeed()
})

test.describe('listArtistSales', () => {
  test('lists only the artist’s own delivered and paid print lines', async () => {
    const rows = seededRows(await listArtistSales(seed.artistAId))

    expect(rows.map((r) => r.earnedCents).sort((a, b) => a - b)).toEqual([
      EARNED.reprinting,
      EARNED.redelivered,
      EARNED.manual,
      EARNED.legacy,
      EARNED.open,
      EARNED.limited,
    ])
    for (const row of rows) {
      expect(row.deliveredAt).toBe(deliveredAt.toISOString())
      expect(row.paidOutAt).toBe(paidAt.toISOString())
      expect(row.currency).toBe('eur')
      expect(row.artworkId).not.toBe(seed.artworkIds.other)
    }
  })

  test('a limited line names its variant and every number; open lines say so', async () => {
    const rows = seededRows(await listArtistSales(seed.artistAId))
    const limited = rows.find((r) => r.earnedCents === EARNED.limited)
    expect(limited).toMatchObject({
      artworkTitle: TITLES.limited,
      quantity: 2,
      edition: { kind: 'limited', numbers: [29, 30], editionSize: 50, variantName: 'Small' },
    })
    for (const cents of [EARNED.open, EARNED.manual, EARNED.legacy]) {
      expect(rows.find((r) => r.earnedCents === cents)).toMatchObject({
        artworkTitle: TITLES.open,
        quantity: 1,
        edition: { kind: 'open' },
      })
    }
  })

  test('another artist sees only their own line', async () => {
    const rows = await listArtistSales(seed.artistBId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      artworkId: seed.artworkIds.other,
      earnedCents: EARNED.otherArtist,
    })
  })

  test('nothing about the buyer is in the result', async () => {
    const rows = seededRows(await listArtistSales(seed.artistAId))
    const allowed = [
      'key',
      'deliveredAt',
      'paidOutAt',
      'artworkId',
      'artworkTitle',
      'artworkImageUrl',
      'quantity',
      'edition',
      'earnedCents',
      'currency',
    ]
    for (const row of rows) expect(Object.keys(row).sort()).toEqual([...allowed].sort())
    const text = JSON.stringify(rows)
    for (const secret of [
      BUYER.buyerEmail,
      BUYER.buyerName,
      BUYER.shippingAddress.line1,
      'Gift Recipient',
    ]) {
      expect(text).not.toContain(secret)
    }
  })
})

test.describe('salesToCsv', () => {
  test('starts with a UTF-8 BOM, so Excel keeps accented titles', () => {
    expect(salesToCsv([]).charCodeAt(0)).toBe(0xfeff)
  })
})

test.describe('the Print sales page', () => {
  test.describe('as the artist', () => {
    test.use({ storageState: 'e2e/.auth/artist.json' })

    test('shows their delivered and paid lines, and nobody else’s', async ({ page }) => {
      await page.goto('/dashboard/sales')
      await page.getByRole('combobox', { name: 'Year' }).selectOption('all')
      const sales = page.getByRole('region', { name: 'Sales, all years' })
      await expect(sales.getByRole('link', { name: TITLES.limited })).toHaveCount(1)
      await expect(sales.getByRole('link', { name: TITLES.open })).toHaveCount(5)
      await expect(
        sales.getByText('No. 29, 30 of 50', { exact: true }).filter({ visible: true }),
      ).toBeVisible()
      await expect(
        sales.getByText('Limited edition · Small', { exact: true }).filter({ visible: true }),
      ).toBeVisible()
      await expect(page.getByText(TITLES.other)).toHaveCount(0)
      await expect(page.getByText(BUYER.buyerName)).toHaveCount(0)
    })
  })

  test.describe('as another account (the admin in their own studio)', () => {
    test.use({ storageState: 'e2e/.auth/admin.json' })

    test('shows none of them', async ({ page }) => {
      await page.goto('/dashboard/sales')
      await expect(page.getByRole('heading', { name: 'Print sales' })).toBeVisible()
      await page.getByRole('combobox', { name: 'Year' }).selectOption('all')
      await expect(page.getByText('Loading…')).toHaveCount(0)
      await expect(page.getByText(tag)).toHaveCount(0)
    })
  })
})
