import { sendArtistPayoutEmail } from '@/lib/emails/artistPayout'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { stripe } from '@/lib/stripe/client'

import { payableAt, whyNot, type SaleStatus } from './sale'
import { saleEvent, signerOf } from './saleEvents'
import { sendSaleStage } from './saleMail'
import { note } from './saleInput'
import { CHANGED, NOT_FOUND, type SaleResult } from './salePayment'
import { factsOf } from './saleWrite'

/**
 * Paying the artist for an original (docs/unique-sales UQ13): once, by Stripe or by hand, and only once
 * the return window has closed and their invoice is in. Server only; the caller has asked
 * `canManageOriginalSales`.
 */

const refuse = (status: 400 | 404 | 409 | 502, error: string) => ({
  ok: false as const,
  status,
  error,
})

/** A transfer that got no answer can be tried again after this. */
const STALE_MS = 5 * 60_000
const ON_ITS_WAY =
  'A payment to the artist is on its way. Reload the page in a few minutes before you try again.'
const NO_ANSWER =
  'Stripe didn’t answer, so the payment may have gone out. Press Pay by Stripe again in 5 minutes: it’s never sent twice.'

const readSale = (id: string) =>
  prisma.uniqueSale.findUnique({
    where: { id },
    select: {
      id: true,
      ref: true,
      artworkId: true,
      status: true,
      piece: true,
      deliveryMethod: true,
      riskNote: true,
      insuranceRef: true,
      trackingRef: true,
      returnsUntil: true,
      artistInvoiceAt: true,
      packedAt: true,
      artistPaidAt: true,
      documents: true,
      artistCents: true,
      paymentIntentId: true,
      artistUser: {
        select: { name: true, email: true, stripeAccountId: true, stripeOnboardingComplete: true },
      },
    },
  })
type PayableSale = NonNullable<Awaited<ReturnType<typeof readSale>>>

const titleOf = (sale: PayableSale) => (sale.piece as { title?: string }).title ?? ''

/**
 * `artistPaidAt` is written before any money moves, so a second press, or the other way of paying,
 * finds it taken. Null: taken by someone else.
 */
async function claim(id: string, now: Date): Promise<Date | null> {
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id, status: 'delivered', artistPaidAt: null },
    data: { artistPaidAt: now },
  })
  return count === 1 ? now : null
}

/** Once: false when the same payment was already written down. */
async function finish(
  actor: Actor,
  sale: PayableSale,
  message: string,
  transferId: string | null,
): Promise<boolean> {
  const signer = await signerOf(actor)
  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.uniqueSale.updateMany({
      where: { id: sale.id, status: 'delivered' },
      data: { status: 'artist_paid', artistTransferId: transferId },
    })
    if (count === 0) return false
    await tx.uniqueSaleEvent.create({
      data: {
        saleId: sale.id,
        ...saleEvent(signer, 'payment', message, { from: 'delivered', to: 'artist_paid' }),
      },
    })
    return true
  })
  if (done) {
    await recordAudit(actor, {
      action: 'sale.payout',
      record: { type: 'artwork', id: sale.artworkId, label: titleOf(sale) },
      details: { sale: `${sale.ref}: ${transferId ? 'by Stripe' : 'by hand'}` },
    })
  }
  return done
}

/** Stripe said no, so nothing left. Anything else (no answer, its own error) may have gone out. */
const refusedByStripe = (error: unknown): boolean => {
  const status = (error as { statusCode?: unknown } | null)?.statusCode
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 409
}

/** Their share, to their connected Stripe account. */
export async function releaseSalePayout(
  actor: Actor,
  id: string,
  now = new Date(),
): Promise<SaleResult> {
  const sale = await readSale(id)
  if (!sale) return refuse(404, NOT_FOUND)
  const why = whyNot(factsOf(sale), 'artist_paid', now)
  if (why) return refuse(409, why)
  const { artistUser } = sale
  if (!artistUser.stripeAccountId || !artistUser.stripeOnboardingComplete) {
    return refuse(409, 'The artist hasn’t connected Stripe yet. Pay them by hand.')
  }
  if (sale.artistCents <= 0) {
    return refuse(409, 'The artist’s share is zero: mark it as paid by hand.')
  }
  // One that got no answer is the SAME payment when tried again (its own key), never a second one.
  const unanswered =
    sale.artistPaidAt && sale.artistPaidAt.getTime() < now.getTime() - STALE_MS
      ? sale.artistPaidAt
      : null
  const attempt = unanswered ?? (await claim(id, now))
  if (!attempt) return refuse(409, ON_ITS_WAY)

  let transferId: string
  try {
    const transfer = await stripe.transfers.create(
      {
        amount: sale.artistCents,
        currency: 'eur',
        destination: artistUser.stripeAccountId,
        transfer_group: sale.paymentIntentId ?? `sale:${sale.id}`,
        description: `Artist payout for original ${sale.ref}`,
        metadata: { uniqueSaleId: sale.id, uniqueSaleRef: sale.ref },
      },
      { idempotencyKey: `payout:sale:${sale.id}:${attempt.getTime()}` },
    )
    transferId = transfer.id
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-payout', extra: { saleId: id } })
    if (!refusedByStripe(error)) return refuse(502, NO_ANSWER)
    await prisma.uniqueSale.updateMany({
      where: { id, status: 'delivered', artistPaidAt: attempt },
      data: { artistPaidAt: null },
    })
    return refuse(
      502,
      'Stripe refused the payment, so the artist hasn’t been paid. Check that your Stripe balance covers it.',
    )
  }

  if (!(await finish(actor, sale, 'Artist paid by Stripe.', transferId))) return { ok: true }
  // The artist gets Stripe's payout email below; their gallerist, the stage's.
  await sendSaleStage(id, 'paid', { artist: false })
  if (!artistUser.email) return { ok: true }
  const told = await sendArtistPayoutEmail({
    to: artistUser.email,
    artistFirstName: artistUser.name,
    artworkTitle: titleOf(sale),
    amountCents: sale.artistCents,
    currency: 'eur',
    transferId,
    original: true,
  })
  if (!told.ok) {
    captureError(new Error(told.error), { flow: 'email', stage: 'sale-payout-email' })
    await prisma.uniqueSaleEvent.create({
      data: {
        saleId: id,
        ...saleEvent(
          { actor: 'system', actorName: null },
          'payment',
          'The email to the artist couldn’t be sent.',
        ),
      },
    })
  }
  return { ok: true }
}

/** Their share, paid outside Stripe: how, and the bank's reference. */
export async function markArtistPaid(
  actor: Actor,
  id: string,
  input: { method?: unknown; reference?: unknown },
  now = new Date(),
): Promise<SaleResult> {
  const line = (value: unknown) => note(value)?.replace(/\s+/g, ' ').slice(0, 120) ?? null
  const method = line(input.method)
  if (!method) return refuse(400, 'Write how you paid the artist, for example SEPA.')
  const reference = line(input.reference)
  const sale = await readSale(id)
  if (!sale) return refuse(404, NOT_FOUND)
  const why = whyNot(factsOf(sale), 'artist_paid', now)
  if (why) return refuse(409, why)
  if (!(await claim(id, now))) return refuse(409, ON_ITS_WAY)
  const how = `Artist paid by hand, ${method}${reference ? `, reference ${reference}` : ''}.`
  if (!(await finish(actor, sale, how, null))) return refuse(409, CHANGED)
  await sendSaleStage(id, 'paid')
  return { ok: true }
}

// ── The Payouts page ──────────────────────────────────────────────────────

const ARTIST = { select: { name: true, lastName: true, email: true } } as const

/** The artists' shares of originals already paid, newest first. */
export async function paidSales(take: number) {
  return prisma.uniqueSale.findMany({
    where: { status: 'artist_paid', artistPaidAt: { not: null } },
    orderBy: { artistPaidAt: 'desc' },
    take,
    select: {
      id: true,
      ref: true,
      piece: true,
      artistCents: true,
      artistPaidAt: true,
      artistTransferId: true,
      artistUser: ARTIST,
    },
  })
}

/** How many wait to be paid today, for the Payouts page's reminder. */
export async function countPayableSales(now = new Date()): Promise<number> {
  const delivered = await prisma.uniqueSale.findMany({
    where: { status: 'delivered', returnsUntil: { lte: now }, artistInvoiceAt: { not: null } },
    select: { status: true, returnsUntil: true, artistInvoiceAt: true },
  })
  return delivered.filter((sale) => payableAt({ ...sale, status: sale.status as SaleStatus }, now))
    .length
}
