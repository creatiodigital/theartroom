import { randomUUID } from 'node:crypto'

import type { Prisma } from '@/generated/prisma'
import type { PendingCartItem } from '@/lib/cart/pendingCartItem'
import { createPrintOrderFromCart } from '@/lib/orders/createPrintOrderFromCart'
import prisma from '@/lib/prisma'

/**
 * Orders for the gallerist-cut specs (docs/gallerist-cut). Built the way the Stripe webhook builds
 * them, `createPrintOrderFromCart` on a staged PendingCart, with a made-up PaymentIntent id: no
 * Stripe call, nothing charged. Emails stay off (SKIP_EMAILS, checked below, as in order-helpers).
 */

export type CutLine = {
  artworkId: string
  artistUserId: string
  galleryCents: number
  artistCents?: number
  productionCents?: number
  quantity?: number
}

export async function placeCutOrder(
  lines: CutLine[],
): Promise<{ orderId: string; paymentIntentId: string; itemIds: string[] }> {
  if (process.env.SKIP_EMAILS !== 'true') {
    throw new Error('Refusing to build an order in-process without SKIP_EMAILS=true (real emails).')
  }
  const paymentIntentId = `pi_e2e_cut_${randomUUID().replace(/-/g, '').slice(0, 20)}`
  const items: PendingCartItem[] = lines.map((line, index) => ({
    lineId: `e2e-cut-${index}`,
    artworkId: line.artworkId,
    artistUserId: line.artistUserId,
    variantId: null,
    editionType: 'open',
    printConfig: { values: {} } as unknown as PendingCartItem['printConfig'],
    quantity: line.quantity ?? 1,
    productionCents: line.productionCents ?? 3000,
    artistCents: line.artistCents ?? 20000,
    galleryCents: line.galleryCents,
    editionNumberIds: [],
  }))
  const total = items.reduce((s, i) => s + i.productionCents + i.artistCents + i.galleryCents, 0)
  await prisma.pendingCart.create({
    data: {
      paymentIntentId,
      buyerEmail: 'e2e-cut-buyer@example.invalid',
      buyerName: 'E2E Cut Buyer',
      shippingAddress: { line1: 'x', city: 'x', postalCode: '1', country: 'ES' },
      country: 'ES',
      items: items as unknown as Prisma.InputJsonValue,
      totalCents: total,
      shippingCents: 0,
      customerVatCents: 0,
      currency: 'eur',
    },
  })
  const created = await createPrintOrderFromCart({ id: paymentIntentId })
  if (!created.ok) throw new Error(`createPrintOrderFromCart failed: ${created.error}`)
  const itemIds = (
    await prisma.printOrderItem.findMany({
      where: { orderId: created.orderId },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })
  ).map((i) => i.id)
  return { orderId: created.orderId, paymentIntentId, itemIds }
}

/** The order Done for that line: delivered, and the artist paid on `paidOutAt` (as /dashboard/sales reads it). */
export async function markLineDone(orderId: string, itemId: string, paidOutAt: Date) {
  const deliveredAt = new Date(paidOutAt.getTime() - 14 * 24 * 3600 * 1000)
  await prisma.printOrder.update({
    where: { id: orderId },
    data: { paymentStatus: 'succeeded', fulfillmentStatus: 'Complete', shippedAt: deliveredAt },
  })
  await prisma.printOrderItem.update({
    where: { id: itemId },
    data: { paidOutAt, transferStatus: 'paid' },
  })
}

/** Everything the specs' orders left: statement lines, statements, the orders (items cascade). */
export async function deleteCutOrders(orderIds: string[], galleristIds: string[] = []) {
  if (orderIds.length === 0 && galleristIds.length === 0) return
  try {
    await prisma.galleristStatementLine.deleteMany({
      where: {
        OR: [
          { orderId: { in: orderIds } },
          { orderItem: { orderId: { in: orderIds } } },
          { statement: { galleristId: { in: galleristIds } } },
        ],
      },
    })
    await prisma.galleristStatement.deleteMany({ where: { galleristId: { in: galleristIds } } })
    // Normally consumed by createPrintOrderFromCart; only a failed build leaves one.
    await prisma.pendingCart.deleteMany({
      where: { paymentIntentId: { startsWith: 'pi_e2e_cut_' } },
    })
    await prisma.printOrder.deleteMany({ where: { id: { in: orderIds } } })
  } catch (error) {
    console.warn('[gallerist cut] order cleanup failed:', error)
  }
}
