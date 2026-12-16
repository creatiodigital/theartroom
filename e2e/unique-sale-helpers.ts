import type { APIRequestContext } from '@playwright/test'

import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { signAnswerToken } from '@/lib/uniqueSales/artistAnswerLink'
import type { BankTransfer } from '@/lib/uniqueSales/bankTransfer'
import { addDays } from '@/lib/uniqueSales/sale'
import { documentsOf } from '@/lib/uniqueSales/saleFiles'
import { Prisma } from '@/generated/prisma'
import prisma from '@/lib/prisma'
import { deletePrivateR2Key } from '@/lib/r2'
import { stripe } from '@/lib/stripe/client'

/** What the sales of originals' specs share (docs/unique-sales UQ9–UQ13). */

export const TERMS = { commissionPct: 25, insurancePct: 1 }
/** The example account of the IBAN standard's own registry: nobody's. */
export const BANK: BankTransfer = {
  accountName: 'E2E The Art Room',
  iban: 'GB82WEST12345698765432',
  bic: 'WESTGB2L',
  bankName: 'E2E Bank',
}

export const PRICE = 145_000
export const STREET = 'E2E Rua Secreta 61214'
export const CITY = 'E2E Vila Escondida'

/** Where the artist's parcels leave from. The street must never leave the artist's own page. */
export const pickup = (country: string) => ({
  contactName: 'E2E Ana',
  line1: STREET,
  city: CITY,
  postalCode: '4000-123',
  country,
  phone: '+351 912 345 678',
  email: 'e2e-ship-from-61214@example.com',
  days: ['mon'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
})
export const BUYER = {
  name: 'E2E Clara Weber',
  email: 'e2e-buyer-61214@example.com',
  phone: '+49 30 1234 5678',
  country: 'DE',
  address: { line1: 'E2E Kastanienallee 12', city: 'Berlin', postalCode: '10435' },
  deliveryNotes: 'Ring Weber.',
}

/** The piece, approved and available again, with no sale. */
export async function approvedPiece(artworkId: string, data: Record<string, unknown> = {}) {
  await deleteSales([artworkId])
  await prisma.artwork.update({
    where: { id: artworkId },
    data: {
      uniqueEnabled: true,
      uniqueReview: 'approved',
      uniqueApprovedAt: new Date(),
      originalStatus: 'available',
      priceCents: PRICE,
      commissionPctOverride: null,
      technique: '<p>Oil on linen</p>',
      heightCm: 60,
      widthCm: 45,
      depthCm: 3,
      weightKg: 2.4,
      packingType: 'unframed_canvas',
      displayCare: ['ready_to_hang', 'condition_marks'],
      conditionNote: 'E2E a small scratch, top left',
      ...data,
    },
    select: { id: true },
  })
}

const SETTINGS = {
  originalsCommissionPct: true,
  originalsInsurancePct: true,
  bankTransfer: true,
} as const

/** Sets the terms for the run, and gives back what puts the real ones back. */
export async function useSaleTerms(): Promise<() => Promise<void>> {
  const before = await prisma.siteSettings.findUnique({ where: { id: 1 }, select: SETTINGS })
  const set = (data: {
    originalsCommissionPct: number | null
    originalsInsurancePct: number | null
    bankTransfer: Prisma.InputJsonValue | typeof Prisma.DbNull
  }) =>
    prisma.siteSettings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
      select: { id: true },
    })
  await set({
    originalsCommissionPct: TERMS.commissionPct,
    originalsInsurancePct: TERMS.insurancePct,
    bankTransfer: BANK,
  })
  return async () => {
    await set({
      originalsCommissionPct: before?.originalsCommissionPct ?? null,
      originalsInsurancePct: before?.originalsInsurancePct ?? null,
      bankTransfer: (before?.bankTransfer as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
    })
  }
}

/** Every sale of these artworks, with the files and the statement lines that hold on to it. */
export async function deleteSales(artworkIds: string[]): Promise<void> {
  const sales = await prisma.uniqueSale.findMany({
    where: { artworkId: { in: artworkIds } },
    select: { id: true, documents: true, conditionPhotos: true, stripePaymentLinkId: true },
  })
  const ids = sales.map(({ id }) => id)
  for (const { documents, conditionPhotos, stripePaymentLinkId } of sales) {
    const photos = (conditionPhotos ?? []) as { key: string }[]
    for (const { key } of [...documentsOf(documents), ...photos]) {
      await deletePrivateR2Key(key).catch(() => {})
    }
    if (stripePaymentLinkId) {
      await stripe.paymentLinks.update(stripePaymentLinkId, { active: false }).catch(() => {})
    }
  }
  await prisma.galleristStatementLine.deleteMany({ where: { uniqueSaleId: { in: ids } } })
  await prisma.inquiry.deleteMany({ where: { artworkId: { in: artworkIds } } })
  await prisma.uniqueSale.deleteMany({ where: { id: { in: ids } } })
}

/** Stripe's message about a payment, signed as Stripe signs it. Nothing is charged. */
export async function payByLink(
  request: APIRequestContext,
  payment: { id: string; saleId: string; amount: number; type?: string; currency?: string },
): Promise<number> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET missing in test env — check .env.local')
  const payload = JSON.stringify({
    id: `evt_${payment.id}`,
    object: 'event',
    type: payment.type ?? 'payment_intent.succeeded',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: payment.id,
        object: 'payment_intent',
        status: 'succeeded',
        amount: payment.amount,
        amount_received: payment.amount,
        currency: payment.currency ?? 'eur',
        metadata: { uniqueSaleId: payment.saleId },
      },
    },
  })
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  } as Parameters<typeof stripe.webhooks.generateTestHeaderString>[0])
  const res = await request.post('/api/webhooks/stripe', {
    headers: { 'stripe-signature': signature, 'content-type': 'application/json' },
    data: payload,
  })
  return res.status()
}

/** The smallest file that is a PDF by its first bytes. */
export const PDF = Buffer.from('%PDF-1.4\n%%EOF\n')

// ── The artist's answer (UQ18) ────────────────────────────────────────────

/** The link of the artist's answer, as their latest email carries it. */
export async function answerToken(saleId: string): Promise<string> {
  const { artistAskedAt } = await prisma.uniqueSale.findUniqueOrThrow({
    where: { id: saleId },
    select: { artistAskedAt: true },
  })
  const secret = feedbackSecret()
  if (!secret) throw new Error('AUTH_SECRET missing from the test env')
  if (!artistAskedAt) throw new Error('The artist wasn’t asked')
  return signAnswerToken(saleId, artistAskedAt, secret)
}

/** A day from today, in Madrid, as the answer's date field sends it. */
export const dayFromToday = (days: number) => madridDate(addDays(new Date(), days))

/** The artist answers, as the page their email opens does: no sign-in. */
export async function artistAnswers(
  api: APIRequestContext,
  saleId: string,
  answer: 'available' | 'not_available',
  pickupDate = dayFromToday(2),
) {
  return api.post('/api/original-sale/answer', {
    data: {
      token: await answerToken(saleId),
      answer,
      ...(answer === 'available' && { pickupDate }),
    },
  })
}

/** The artist's Yes (UQ18): the sale moves on to Awaiting payment, as every sale's first step. */
export async function artistSaysYes(api: APIRequestContext, saleId: string) {
  const res = await artistAnswers(api, saleId, 'available')
  if (res.status() !== 200) throw new Error(`The artist’s yes was refused: ${await res.text()}`)
}
