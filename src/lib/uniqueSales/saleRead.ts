import { Prisma } from '@/generated/prisma'
import { objectDimensionsText } from '@/lib/artwork/objectArtwork'
import { originalsCutAtPayment } from '@/lib/galleristCut/cutsAtPayment'
import type { Actor } from '@/lib/gallerists/actor'
import { canManageOriginalSales } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import { getOriginalsPricing } from '@/lib/settings'

import { packingPhotosOf } from './artistSale'
import { saleChecklist } from './packingChecklist'
import { photoIdOf } from './packingStore'
import type { PickupAddress } from './pickupAddress'
import {
  customerTotalCents,
  nextStatuses,
  payableAt,
  phaseOf,
  shipsAsParcel,
  whyNot,
  type DeliveryMethod,
  type SaleStatus,
} from './sale'
import { documentsOf, type StoredPhoto } from './saleFiles'
import type { PieceSnapshot } from './saleStart'
import { getSaleTerms } from './saleTerms'
import {
  saleLines,
  type BuyerAddress,
  type PaymentMethod,
  type SaleRow,
  type SaleSource,
  type SaleView,
} from './saleView'
import { factsOf } from './saleWrite'

/**
 * The sales of originals as Admin › Sales › Unique pieces shows them (docs/unique-sales UQ10, UQ11).
 * Every admin reads them. Only the super admin is sent where a piece ships from, whether the rate was
 * its own, and the bank details. Server only; the caller has asked `original.control`.
 */

const fullName = (user: { name: string; lastName: string }) =>
  `${user.name} ${user.lastName}`.trim()

const ROW = {
  id: true,
  ref: true,
  createdAt: true,
  source: true,
  status: true,
  piece: true,
  buyerName: true,
  buyerEmail: true,
  buyerCountry: true,
  buyerAddress: true,
  priceCents: true,
  shippingCents: true,
  paymentMethod: true,
  offerValidUntil: true,
  artistAnswerBy: true,
  artistRemindedAt: true,
  deliveryMethod: true,
  riskNote: true,
  insuranceRef: true,
  trackingRef: true,
  returnsUntil: true,
  artistInvoiceAt: true,
  packedAt: true,
  documents: true,
  artwork: {
    select: { shipFromAddress: true, user: { select: { pickupAddress: true } } },
  },
} as const satisfies Prisma.UniqueSaleSelect
type StoredRow = Prisma.UniqueSaleGetPayload<{ select: typeof ROW }>

const isAnswer = (value: string | null): value is 'available' | 'not_available' | 'no_answer' =>
  value === 'available' || value === 'not_available' || value === 'no_answer'

/** Where it goes: the city once there is an address. */
const goesTo = (sale: StoredRow) =>
  (sale.buyerAddress as BuyerAddress | null)?.city ||
  (sale.buyerCountry ? getCountryName(sale.buyerCountry) : null)

function toRow(sale: StoredRow, manages: boolean, now: Date): SaleRow {
  const piece = sale.piece as PieceSnapshot
  const origin = (sale.artwork.shipFromAddress ??
    sale.artwork.user.pickupAddress) as PickupAddress | null
  const from = manages ? origin?.city : null
  const to = goesTo(sale)
  return {
    id: sale.id,
    ref: sale.ref,
    createdAt: sale.createdAt.toISOString(),
    title: piece.title,
    artist: piece.artistName,
    source: sale.source as SaleSource,
    route: from && to ? `${from} → ${to}` : to ? `To ${to}` : '',
    buyerName: sale.buyerName,
    buyerEmail: sale.buyerEmail,
    phase: phaseOf({ status: sale.status as SaleStatus, returnsUntil: sale.returnsUntil }, now),
    ...saleLines(
      {
        ...factsOf(sale),
        paymentMethod: sale.paymentMethod,
        offerValidUntil: sale.offerValidUntil,
        artistAnswerBy: sale.artistAnswerBy,
        artistRemindedAt: sale.artistRemindedAt,
      },
      now,
    ),
    totalCents: customerTotalCents(sale),
  }
}

/** Every sale, newest first: the page counts its tabs and searches in them. */
export async function listSales(actor: Actor, now = new Date()): Promise<SaleRow[]> {
  const sales = await prisma.uniqueSale.findMany({ orderBy: { createdAt: 'desc' }, select: ROW })
  const manages = canManageOriginalSales(actor)
  return sales.map((sale) => toRow(sale, manages, now))
}

// ── One sale ──────────────────────────────────────────────────────────────

export async function readSale(
  actor: Actor,
  id: string,
  now = new Date(),
): Promise<SaleView | null> {
  const sale = await prisma.uniqueSale.findUnique({
    where: { id },
    select: {
      ...ROW,
      artworkId: true,
      artistUserId: true,
      conditionNote: true,
      conditionPhotos: true,
      buyerPhone: true,
      deliveryNotes: true,
      commissionPct: true,
      commissionSource: true,
      artistCents: true,
      galleryCents: true,
      insurancePct: true,
      insuranceCents: true,
      vatCents: true,
      galleristCutPct: true,
      galleristCents: true,
      galleristUser: { select: { name: true, lastName: true } },
      stripePaymentLinkUrl: true,
      paymentIntentId: true,
      paidAt: true,
      carrier: true,
      trackingUrl: true,
      shippedAt: true,
      deliveredAt: true,
      artistPaidAt: true,
      artistTransferId: true,
      artistAnswer: true,
      artistAnsweredAt: true,
      pickupDate: true,
      packingChecked: true,
      packingPhotos: true,
      artistUser: {
        select: {
          email: true,
          pickupAddress: true,
          stripeAccountId: true,
          stripeOnboardingComplete: true,
          managedBy: { select: { name: true, lastName: true } },
        },
      },
      artwork: {
        select: {
          imageUrl: true,
          packingApprovedAt: true,
          shipFromAddress: true,
          user: { select: { pickupAddress: true } },
        },
      },
      inquiries: {
        orderBy: { createdAt: 'asc' },
        take: 1,
        select: { message: true, createdAt: true },
      },
      events: { orderBy: [{ at: 'desc' }, { id: 'desc' }] },
    },
  })
  if (!sale) return null

  const manages = canManageOriginalSales(actor)
  const status = sale.status as SaleStatus
  const facts = factsOf(sale)
  const piece = sale.piece as PieceSnapshot
  const iso = (date: Date | null) => date?.toISOString() ?? null
  const origin = (sale.artwork.shipFromAddress ??
    sale.artwork.user.pickupAddress) as PickupAddress | null

  // Fixed when the buyer pays; before that, what it would be today.
  const cutFinal = sale.paidAt !== null
  const cut = cutFinal
    ? sale.galleristUser && sale.galleristCents !== null
      ? {
          gallerist: fullName(sale.galleristUser),
          pct: sale.galleristCutPct ?? 0,
          cents: sale.galleristCents,
        }
      : null
    : await estimatedCut(sale.artistUserId, sale.galleryCents)

  return {
    ...toRow(sale, manages, now),
    status,
    canManage: manages,
    artworkId: sale.artworkId,
    facts: {
      deliveryMethod: sale.deliveryMethod as DeliveryMethod,
      riskNote: sale.riskNote,
      insuranceRef: sale.insuranceRef,
      carrier: sale.carrier,
      trackingRef: sale.trackingRef,
      trackingUrl: sale.trackingUrl,
      shippedAt: iso(sale.shippedAt),
      deliveredAt: iso(sale.deliveredAt),
      returnsUntil: iso(sale.returnsUntil),
      artistInvoiceAt: iso(sale.artistInvoiceAt),
      paidAt: iso(sale.paidAt),
      artistPaidAt: status === 'artist_paid' ? iso(sale.artistPaidAt) : null,
    },
    moves: nextStatuses(facts).map((to) => ({ to, why: whyNot(facts, to, now) })),
    packing: shipsAsParcel(sale.deliveryMethod as DeliveryMethod)
      ? {
          items: saleChecklist(sale).map(({ id, label }) => ({
            label,
            checked: sale.packingChecked.includes(id),
          })),
          photos: packingPhotosOf(sale.packingPhotos).map(({ key, step }) => ({
            id: photoIdOf(key),
            step,
          })),
          packedAt: iso(sale.packedAt),
          approved: sale.artwork.packingApprovedAt !== null,
        }
      : null,
    artistAsk: {
      answerBy: iso(sale.artistAnswerBy),
      remindedAt: iso(sale.artistRemindedAt),
      answer: isAnswer(sale.artistAnswer) ? sale.artistAnswer : null,
      answeredAt: iso(sale.artistAnsweredAt),
      pickupDate: iso(sale.pickupDate),
    },
    payment: {
      method: sale.paymentMethod as PaymentMethod | null,
      offerValidUntil: iso(sale.offerValidUntil),
      linkUrl: sale.stripePaymentLinkUrl,
      paymentIntentId: sale.paymentIntentId,
      ...(manages && { bank: (await getSaleTerms()).bank }),
    },
    money: {
      priceCents: sale.priceCents,
      shippingCents: sale.shippingCents,
      vatCents: sale.vatCents,
      commissionPct: sale.commissionPct,
      ...(manages && { commissionSource: sale.commissionSource as 'general' | 'override' }),
      artistCents: sale.artistCents,
      galleryCents: sale.galleryCents,
      insurancePct: sale.insurancePct,
      insuranceCents: sale.insuranceCents,
      keepsCents: sale.galleryCents - (sale.insuranceCents ?? 0) - (cut?.cents ?? 0),
      cut,
      cutFinal,
    },
    payout: {
      payableSince: iso(payableAt(facts, now)),
      stripeReady: Boolean(
        sale.artistUser.stripeAccountId && sale.artistUser.stripeOnboardingComplete,
      ),
      transferId: sale.artistTransferId,
      unanswered: status === 'delivered' && sale.artistPaidAt !== null,
    },
    buyer: {
      name: sale.buyerName,
      email: sale.buyerEmail,
      phone: sale.buyerPhone,
      country: sale.buyerCountry,
      address: sale.buyerAddress as BuyerAddress | null,
      deliveryNotes: sale.deliveryNotes,
    },
    artistPanel: {
      email: sale.artistUser.email,
      gallerist: sale.artistUser.managedBy && fullName(sale.artistUser.managedBy),
      addressOnFile: origin !== null,
      ...(manages && {
        shipsFrom: origin && `${origin.city}, ${getCountryName(origin.country)}`,
      }),
    },
    piece: {
      imageUrl: sale.artwork.imageUrl,
      line: [piece.medium, objectDimensionsText(piece)].filter(Boolean).join(' · '),
      care: piece.care ?? [],
      conditionNote: sale.conditionNote,
      conditionPhotos: ((sale.conditionPhotos ?? []) as StoredPhoto[]).map(({ label }, index) => ({
        index,
        label: label ?? 'Photo',
      })),
    },
    documents: documentsOf(sale.documents).map(({ key: _, ...document }) => document),
    inquiry: sale.inquiries[0]
      ? { message: sale.inquiries[0].message, at: sale.inquiries[0].createdAt.toISOString() }
      : null,
    events: sale.events.map(({ id: eventId, at, actorName, message, kind, toStatus }) => ({
      id: eventId,
      at: at.toISOString(),
      by: actorName ?? 'The Art Room',
      message: message ?? '',
      kind,
      to: toStatus as SaleStatus | null,
    })),
  }
}

async function estimatedCut(artistUserId: string, galleryCents: number) {
  const { galleristUserId, galleristCutPct, galleristCents } = await originalsCutAtPayment(
    prisma,
    artistUserId,
    galleryCents,
  )
  if (!galleristUserId || galleristCents === null) return null
  const gallerist = await prisma.user.findUnique({
    where: { id: galleristUserId },
    select: { name: true, lastName: true },
  })
  return gallerist
    ? { gallerist: fullName(gallerist), pct: galleristCutPct ?? 0, cents: galleristCents }
    : null
}

// ── To start one ──────────────────────────────────────────────────────────

export type PieceForSale = { id: string; title: string; artist: string; priceCents: number | null }

/** What Start a sale needs: the pieces it can sell, and what's still missing in Pricing. */
export async function readSaleStart() {
  const [pieces, pricing, terms] = await Promise.all([
    prisma.artwork.findMany({
      where: { uniqueEnabled: true, uniqueReview: 'approved', originalStatus: 'available' },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        name: true,
        priceCents: true,
        user: { select: { name: true, lastName: true } },
      },
    }),
    getOriginalsPricing(),
    getSaleTerms(),
  ])
  return {
    pieces: pieces.map(
      (piece): PieceForSale => ({
        id: piece.id,
        title: piece.title || piece.name,
        artist: fullName(piece.user),
        priceCents: piece.priceCents,
      }),
    ),
    missing: [
      pricing.commissionPct === null && 'the commission on originals',
      terms.insurancePct === null && 'the insurance rate',
      terms.bank === null && 'the bank details',
    ].filter((one) => one !== false),
  }
}
