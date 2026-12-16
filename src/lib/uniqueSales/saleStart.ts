import { randomUUID } from 'node:crypto'

import { Prisma } from '@/generated/prisma'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { plainTextOf } from '@/lib/richText/headingAnchors'
import { getOriginalsPricing } from '@/lib/settings'

import { askAt, deadlineText } from './artistAnswer'
import { canBuyAtOnce } from './insurer'
import { needsPackingApproval } from './packing'
import {
  careLines,
  isOriginalOnSale,
  isPackingType,
  isValidPriceCents,
  readAnswers,
  splitCondition,
} from './piece'
import type { PickupAddress } from './pickupAddress'
import { refOf, saleMoney, type DeliveryMethod } from './sale'
import { saleEvent, signerOf } from './saleEvents'
import { copyConditionPhotos, dropFiles, type StoredPhoto } from './saleFiles'
import { isCents, parseBuyer, parseDelivery, parsePaymentMethod } from './saleInput'
import { sendSaleStage } from './saleMail'
import { getSaleTerms } from './saleTerms'

/**
 * Starting a sale of an original (docs/unique-sales UQ11), from an inquiry or by hand: what is sold and
 * on which terms is frozen here (UQ9), and the piece goes from Available to Reserved in the same step,
 * so two sales can't hold it. Server only; the caller has asked `canManageOriginalSales`.
 */

/** The piece as it was sold (`UniqueSale.piece`). */
export type PieceSnapshot = {
  title: string
  artistName: string
  year: string | null
  medium: string | null
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
  weightKg: number | null
  packingType: string | null
  care: { title: string; text: string }[]
}

export type StartResult =
  | { ok: true; id: string; ref: string }
  | { ok: false; status: 400 | 404 | 409; error: string }
const refuse = (status: 400 | 404 | 409, error: string) => ({ ok: false as const, status, error })

const TAKEN = 'This piece isn’t available any more. Reload the page.'
export const ROUTE_NOT_COVERED =
  'Our insurer doesn’t cover a shipment from where the piece is to that country. Choose another delivery.'

const PACKING_NOT_COVERED =
  'Our insurer hasn’t approved this piece’s packing. Add its approval on the piece’s page, or choose another delivery.'

export async function startSale(
  actor: Actor,
  input: Record<string, unknown>,
  now = new Date(),
): Promise<StartResult> {
  const artworkId = typeof input.artworkId === 'string' ? input.artworkId : ''
  const artwork = await prisma.artwork.findUnique({
    where: { id: artworkId },
    select: {
      id: true,
      userId: true,
      title: true,
      name: true,
      artworkType: true,
      year: true,
      technique: true,
      heightCm: true,
      widthCm: true,
      depthCm: true,
      weightKg: true,
      uniqueEnabled: true,
      uniqueReview: true,
      originalStatus: true,
      priceCents: true,
      commissionPctOverride: true,
      packingType: true,
      packingApprovedAt: true,
      displayCare: true,
      conditionNote: true,
      shipFromAddress: true,
      user: { select: { name: true, lastName: true, pickupAddress: true } },
    },
  })
  if (!artwork) return refuse(404, 'Choose a piece.')
  if (!isOriginalOnSale(artwork)) return refuse(409, 'This piece isn’t approved for sale.')
  if (artwork.originalStatus !== 'available') return refuse(409, TAKEN)

  const buyer = parseBuyer(input.buyer)
  if (!buyer.ok) return refuse(400, buyer.error)
  const delivery = parseDelivery(input.deliveryMethod, input.riskNote)
  if (!delivery.ok) return refuse(400, delivery.error)
  const payment = parsePaymentMethod(input.paymentMethod)
  if (!payment.ok) return refuse(400, payment.error)
  const priceCents = input.priceCents
  if (!isValidPriceCents(priceCents)) return refuse(400, 'Enter the price agreed with the buyer.')
  const shippingCents = input.shippingCents ?? null
  if (shippingCents !== null && !isCents(shippingCents)) {
    return refuse(400, 'Enter the shipping charged to the buyer, or leave it empty.')
  }

  const [pricing, terms] = await Promise.all([getOriginalsPricing(), getSaleTerms()])
  const commissionPct = artwork.commissionPctOverride ?? pricing.commissionPct
  if (commissionPct === null) {
    return refuse(409, 'Set the commission on originals first, in Sales › Pricing.')
  }
  const { method } = delivery.value
  if (method === 'courier' && terms.insurancePct === null) {
    return refuse(409, 'Set the insurance rate on originals first, in Sales › Pricing.')
  }
  if (payment.value === 'bank_transfer' && terms.bank === null) {
    return refuse(409, 'Add the gallery’s bank details first, in Sales › Pricing.')
  }
  const from = (artwork.shipFromAddress ?? artwork.user.pickupAddress) as PickupAddress | null
  if (!routeIsCovered(method, from?.country ?? null, buyer.value.buyerCountry)) {
    return refuse(409, ROUTE_NOT_COVERED)
  }
  const { answers } = splitCondition(readAnswers(artwork.displayCare))
  const packingType = isPackingType(artwork.packingType) ? artwork.packingType : null
  if (
    method === 'courier' &&
    !artwork.packingApprovedAt &&
    needsPackingApproval({
      artworkType: artwork.artworkType,
      packingType,
      chosen: answers.chosen,
    })
  ) {
    return refuse(409, PACKING_NOT_COVERED)
  }
  const { galleryKeepsCents: _, ...money } = saleMoney({
    priceCents,
    commissionPct,
    insurancePct: terms.insurancePct,
    method,
  })

  const inquiry =
    typeof input.inquiryId === 'string'
      ? await prisma.inquiry.findUnique({ where: { id: input.inquiryId }, select: { id: true } })
      : null
  if (input.inquiryId && !inquiry) return refuse(404, 'That inquiry isn’t there any more.')

  const title = artwork.title || artwork.name
  const piece: PieceSnapshot = {
    title,
    artistName: `${artwork.user.name} ${artwork.user.lastName}`.trim(),
    year: artwork.year,
    medium: (artwork.technique && plainTextOf(artwork.technique).trim()) || null,
    heightCm: artwork.heightCm,
    widthCm: artwork.widthCm,
    depthCm: artwork.depthCm,
    weightKg: artwork.weightKg,
    packingType: artwork.packingType,
    care: careLines({ artworkType: artwork.artworkType, packingType, answers }),
  }

  const id = randomUUID()
  let photos: StoredPhoto[]
  try {
    photos = await copyConditionPhotos(artwork.id, id)
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-condition-photos' })
    return refuse(409, 'Its condition photos couldn’t be copied. Please try again.')
  }

  const signer = await signerOf(actor)
  const source = inquiry ? 'inquiry' : 'manual'
  const data = {
    id,
    artworkId: artwork.id,
    artistUserId: artwork.userId,
    source,
    // Its artist confirms first (UQ18): the offer, and its 5 days, wait for their yes.
    status: 'awaiting_artist',
    ...askAt(now),
    piece,
    conditionNote: artwork.conditionNote,
    conditionPhotos: photos,
    ...buyer.value,
    buyerAddress: buyer.value.buyerAddress ?? Prisma.DbNull,
    priceCents,
    commissionPct,
    commissionSource: artwork.commissionPctOverride === null ? 'general' : 'override',
    ...money,
    shippingCents,
    paymentMethod: payment.value,
    deliveryMethod: method,
    riskNote: delivery.value.riskNote,
  } satisfies Omit<Prisma.UniqueSaleUncheckedCreateInput, 'ref'>

  // Two sales started at the same moment ask for the same number: the second one tries the next.
  for (let attempt = 0; ; attempt++) {
    try {
      const ref = await prisma.$transaction(async (tx) => {
        const { count } = await tx.artwork.updateMany({
          where: {
            id: artwork.id,
            uniqueEnabled: true,
            uniqueReview: 'approved',
            originalStatus: 'available',
            // As read above: what is frozen is what was on sale.
            commissionPctOverride: artwork.commissionPctOverride,
          },
          // An editor left open can't save over it (docs/gallerists G3).
          data: { originalStatus: 'reserved', editVersion: { increment: 1 } },
        })
        if (count === 0) return null
        const next = refOf((await lastRefNumber(tx)) + 1)
        await tx.uniqueSale.create({
          data: {
            ...data,
            ref: next,
            events: {
              create: saleEvent(
                signer,
                'status',
                `${inquiry ? 'Sale started from an inquiry' : 'Sale started by hand'}. The piece is Reserved, and the artist is asked to confirm by ${deadlineText(data.artistAnswerBy)}.`,
                { to: 'awaiting_artist' },
              ),
            },
          },
          select: { id: true },
        })
        if (inquiry) {
          await tx.inquiry.update({
            where: { id: inquiry.id },
            data: { saleId: id, handledAt: now },
            select: { id: true },
          })
        }
        return next
      })
      if (ref === null) {
        await dropFiles(photos.map(({ key }) => key))
        return refuse(409, TAKEN)
      }
      await recordAudit(actor, {
        action: 'sale.start',
        record: { type: 'artwork', id: artwork.id, label: title },
        details: { sale: ref },
      })
      await sendSaleStage(id, 'ask')
      return { ok: true, id, ref }
    } catch (error) {
      const taken = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
      if (taken && attempt < 4) continue
      await dropFiles(photos.map(({ key }) => key))
      throw error
    }
  }
}

/** The gallery's courier only carries what the insurer covers (UQ8); unknown countries are asked later. */
export const routeIsCovered = (
  method: DeliveryMethod,
  from: string | null,
  to: string | null,
): boolean => method !== 'courier' || !from || !to || canBuyAtOnce({ from, to })

async function lastRefNumber(tx: Prisma.TransactionClient): Promise<number> {
  const [row] = await tx.$queryRaw<{ last: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING("ref" FROM 4) AS INTEGER)) AS last
    FROM "UniqueSale" WHERE "ref" ~ '^UP-[0-9]+$'`
  return row?.last ?? 0
}
