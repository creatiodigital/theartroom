import { EMAIL_BRAND } from '@/lib/emails/brand'
import { sendAdminCriticalAlert } from '@/lib/emails/adminCriticalAlert'
import { originalsCutAtPayment } from '@/lib/galleristCut/cutsAtPayment'
import type { Actor } from '@/lib/gallerists/actor'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { stripe } from '@/lib/stripe/client'

import { customerTotalCents, STATUS_LABELS, type SaleStatus } from './sale'
import { saleEvent, signerOf, STRIPE, SYSTEM, type Signer } from './saleEvents'
import { sendSaleStage } from './saleMail'

/**
 * The payment of an original sold through Inquire to buy (docs/unique-sales UQ12): marked by hand for a
 * bank transfer, or by Stripe for a payment link of this sale alone. Never a PrintOrder. Server only;
 * the caller has asked `canManageOriginalSales` for what a person does.
 */

export type SaleResult = { ok: true } | { ok: false; status: 400 | 404 | 409 | 502; error: string }
const refuse = (status: 400 | 404 | 409 | 502, error: string) => ({
  ok: false as const,
  status,
  error,
})
export const CHANGED = 'This sale changed since you opened it. Reload the page.'
export const NOT_FOUND = 'This sale isn’t there any more.'

// ── Paid ──────────────────────────────────────────────────────────────────

/**
 * Awaiting payment → Paid, once: the piece is Sold, and the gallerist's cut is fixed at today's rate,
 * as on prints. False when the sale wasn't waiting for its payment any more.
 */
export async function settlePaid(
  saleId: string,
  signer: Signer,
  message: string,
  paymentIntentId: string | null = null,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.uniqueSale.updateMany({
      where: { id: saleId, status: 'awaiting_payment' },
      data: {
        status: 'paid',
        paidAt: new Date(),
        paymentIntentId,
        paymentMethod: paymentIntentId ? 'stripe_link' : 'bank_transfer',
      },
    })
    if (count === 0) return false
    const sale = await tx.uniqueSale.findUniqueOrThrow({
      where: { id: saleId },
      select: { artworkId: true, artistUserId: true, galleryCents: true },
    })
    await tx.uniqueSale.update({
      where: { id: saleId },
      data: {
        ...(await originalsCutAtPayment(tx, sale.artistUserId, sale.galleryCents)),
        events: {
          create: saleEvent(signer, 'payment', `${message} The piece is Sold.`, {
            from: 'awaiting_payment',
            to: 'paid',
          }),
        },
      },
      select: { id: true },
    })
    await tx.artwork.update({
      where: { id: sale.artworkId },
      data: { originalStatus: 'sold', editVersion: { increment: 1 } },
      select: { id: true },
    })
    return true
  })
}

// ── Released ──────────────────────────────────────────────────────────────

/**
 * Awaiting payment → Released: the piece is Available again. `endedBy`: only if the offer is past its
 * last day at that moment, so a day added meanwhile keeps it.
 */
export async function releaseSale(
  sale: { id: string; artworkId: string; stripePaymentLinkId: string | null; status?: string },
  signer: Signer,
  message: string,
  endedBy?: Date,
): Promise<SaleResult> {
  if (sale.stripePaymentLinkId && !(await closeLink(sale.stripePaymentLinkId))) {
    return refuse(
      502,
      'Stripe couldn’t close the payment link, so it can still be paid. Try again.',
    )
  }
  // Before the artist's answer too (UQ18): the buyer can change their mind while they're asked.
  const from = sale.status === 'awaiting_artist' ? 'awaiting_artist' : 'awaiting_payment'
  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.uniqueSale.updateMany({
      where: {
        id: sale.id,
        status: from,
        ...(endedBy && { offerValidUntil: { lt: endedBy } }),
      },
      data: { status: 'released', stripePaymentLinkUrl: null },
    })
    if (count === 0) return false
    await tx.artwork.updateMany({
      where: { id: sale.artworkId, originalStatus: 'reserved' },
      data: { originalStatus: 'available', editVersion: { increment: 1 } },
    })
    await tx.uniqueSaleEvent.create({
      data: {
        saleId: sale.id,
        ...saleEvent(signer, 'status', `${message} The piece is Available again.`, {
          from,
          to: 'released',
        }),
      },
    })
    return true
  })
  if (!done) return refuse(409, CHANGED)
  // The artist keeps it ready, or was asked: tell them it isn't going ahead.
  await sendSaleStage(sale.id, 'released')
  return { ok: true }
}

/**
 * The offers past their last day without a payment, released by the daily job (PLAN.md, "from inquiry
 * to payment"). Never throws: one that can't be released is reported, and tried again the next day.
 */
export async function releaseEndedOffers(now = new Date()): Promise<void> {
  const report = (error: unknown, sale?: string) =>
    captureError(error, { flow: 'admin', stage: 'sale-offers-ended', extra: { sale } })
  const ended = await prisma.uniqueSale
    .findMany({
      where: { status: 'awaiting_payment', offerValidUntil: { lt: now } },
      select: { id: true, ref: true, artworkId: true, stripePaymentLinkId: true },
    })
    .catch((error: unknown) => {
      report(error)
      return []
    })
  for (const sale of ended) {
    try {
      const res = await releaseSale(sale, SYSTEM, 'The offer ended without a payment.', now)
      // Paid or extended at this same moment: nothing to do.
      if (!res.ok && res.status !== 409) report(new Error(res.error), sale.ref)
    } catch (error) {
      report(error, sale.ref)
    }
  }
}

// ── The payment link ──────────────────────────────────────────────────────

const LINK_SALE = {
  id: true,
  ref: true,
  status: true,
  piece: true,
  priceCents: true,
  shippingCents: true,
  stripePaymentLinkId: true,
  buyerEmail: true,
} as const

/** A Stripe link for this sale and this amount, good for one payment. */
export async function createPaymentLink(actor: Actor, id: string): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: LINK_SALE })
  if (!sale) return refuse(404, NOT_FOUND)
  if (sale.status !== 'awaiting_payment') return refuse(409, CHANGED)
  if (sale.stripePaymentLinkId) return refuse(409, 'This sale already has a payment link.')

  const { title } = sale.piece as { title: string }
  const line = (name: string, cents: number) => ({
    quantity: 1,
    price_data: { currency: 'eur', unit_amount: cents, product_data: { name } },
  })
  const metadata = { uniqueSaleId: sale.id, uniqueSaleRef: sale.ref }
  let link: { id: string; url: string }
  try {
    link = await stripe.paymentLinks.create({
      line_items: [
        line(`${title} (original)`, sale.priceCents),
        ...(sale.shippingCents ? [line('Shipping', sale.shippingCents)] : []),
      ],
      restrictions: { completed_sessions: { limit: 1 } },
      metadata,
      // On the payment itself: `onSalePaid` knows the sale by it.
      payment_intent_data: { metadata, description: `Original ${sale.ref}` },
      after_completion: { type: 'redirect', redirect: { url: EMAIL_BRAND.siteUrl } },
    })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-payment-link', extra: { saleId: id } })
    return refuse(502, 'Stripe couldn’t create the link. Please try again.')
  }

  const signer = await signerOf(actor)
  const amount = formatDisplayPrice(customerTotalCents(sale))
  const stored = await prisma.uniqueSale.updateMany({
    // Only for the amount it was made for, and once: pressed twice, the second link is closed below.
    where: {
      id,
      status: 'awaiting_payment',
      stripePaymentLinkId: null,
      shippingCents: sale.shippingCents,
    },
    data: {
      stripePaymentLinkId: link.id,
      stripePaymentLinkUrl: link.url,
      paymentMethod: 'stripe_link',
    },
  })
  if (stored.count === 0) {
    await closeLink(link.id)
    return refuse(409, CHANGED)
  }
  await prisma.uniqueSaleEvent.create({
    data: { saleId: id, ...saleEvent(signer, 'payment', `Payment link created for ${amount}.`) },
  })
  return { ok: true }
}

/** The link stops working: before another amount, a bank transfer, or a release. */
export async function cancelPaymentLink(actor: Actor, id: string): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: LINK_SALE })
  if (!sale) return refuse(404, NOT_FOUND)
  if (sale.status !== 'awaiting_payment' || !sale.stripePaymentLinkId) return refuse(409, CHANGED)
  if (!(await closeLink(sale.stripePaymentLinkId))) {
    return refuse(502, 'Stripe couldn’t close the payment link. Please try again.')
  }
  await prisma.uniqueSale.updateMany({
    where: { id, stripePaymentLinkId: sale.stripePaymentLinkId },
    data: {
      stripePaymentLinkId: null,
      stripePaymentLinkUrl: null,
      paymentMethod: 'bank_transfer',
    },
  })
  await prisma.uniqueSaleEvent.create({
    data: { saleId: id, ...saleEvent(await signerOf(actor), 'payment', 'Payment link closed.') },
  })
  return { ok: true }
}

/** False when Stripe didn't confirm it: it may still take a payment. */
export async function closeLink(linkId: string): Promise<boolean> {
  try {
    await stripe.paymentLinks.update(linkId, { active: false })
    return true
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-payment-link-close', extra: { linkId } })
    return false
  }
}

// ── What Stripe says ──────────────────────────────────────────────────────

/** A PaymentIntent, as far as this reads it. */
export type SalePayment = {
  id: string
  amount_received?: number
  currency?: string
  metadata?: Record<string, string> | null
}

/** Is a payment an original's? Then nothing of the prints' orders applies to it. */
export const isSalePayment = (pi: Pick<SalePayment, 'metadata'>): boolean =>
  Boolean(pi.metadata?.uniqueSaleId)

/**
 * `payment_intent.succeeded` of a payment link (also the late success of a payment that takes days):
 * the sale is Paid. Stripe repeats its messages, so the second one does nothing. Money that doesn't
 * match a sale still waiting for it is never dropped: it's written on the record and the gallery is told.
 */
export async function onSalePaid(pi: SalePayment): Promise<void> {
  const saleId = pi.metadata?.uniqueSaleId
  if (!saleId) return
  const sale = await prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: { ...LINK_SALE, paymentIntentId: true },
  })
  // Another environment's sale: Stripe's test account is shared.
  if (!sale) {
    captureError(new Error('Payment of an unknown sale of an original'), {
      flow: 'webhook',
      stage: 'unique-sale-unknown',
      level: 'warning',
      extra: { saleId, paymentIntentId: pi.id },
    })
    return
  }
  if (sale.paymentIntentId === pi.id) return

  const expected = customerTotalCents(sale)
  const right = pi.currency === 'eur' && pi.amount_received === expected
  if (right) {
    const message = `Paid by link: ${formatDisplayPrice(expected)}.`
    if (await settlePaid(saleId, STRIPE, message, pi.id)) {
      // Loaded here: the PDF code stays out of everything that imports this file.
      const { afterPaid } = await import('./saleDocuments')
      await afterPaid(saleId)
      return
    }
    // The same message twice at the same moment: the other one did it.
    const now = await prisma.uniqueSale.findUnique({
      where: { id: saleId },
      select: { paymentIntentId: true },
    })
    if (now?.paymentIntentId === pi.id) return
  }

  const told = await prisma.uniqueSaleEvent.findFirst({
    where: { saleId, payload: { path: ['paymentIntentId'], equals: pi.id } },
    select: { id: true },
  })
  if (told) return
  const problem = right
    ? 'A payment by link arrived, but the sale wasn’t waiting for one any more.'
    : 'A payment by link arrived for another amount than the sale’s.'
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId,
      ...saleEvent(STRIPE, 'payment', `${problem} Check it in Stripe.`, {
        payload: { paymentIntentId: pi.id, amount: pi.amount_received, currency: pi.currency },
      }),
    },
  })
  await sendAdminCriticalAlert({
    title: `Original ${sale.ref}: check a payment`,
    problem,
    paymentIntentId: pi.id,
    context: { Sale: sale.ref, Status: STATUS_LABELS[sale.status as SaleStatus] },
    whatToDo: [
      `Open ${sale.ref} in Admin › Sales › Unique pieces and compare it with the payment in Stripe.`,
      'If the sale no longer stands, refund the payment in Stripe.',
    ],
  })
}
