import type { Prisma } from '@/generated/prisma'
import { SALE_SELECT, saleFromRow } from '@/lib/editions/artworkSale'
import prisma from '@/lib/prisma'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import { plainParagraphsOf } from '@/lib/richText/headingAnchors'
import { getGalleryCommissionRates, getOriginalsPricing, getPurchasesPaused } from '@/lib/settings'

import { careLines, CONDITIONS, isPackingType, readAnswers, splitCondition } from './piece'
import type { PickupAddress } from './pickupAddress'
import {
  originalStatusOf,
  publicPriceCents,
  STATUS_ORDER,
  type OriginalCard,
  type PublicOriginal,
} from './publicOriginal'

/**
 * Every public read of an original (docs/unique-sales UQ6). The one place that names its private
 * fields for a visitor, after checking it's approved, and turns them into what a visitor may know
 * (./publicOriginal). Server only. The caller has checked the artist is published.
 */

/** `isOriginalOnSale`, as a query. */
export const ORIGINAL_ON_SALE_WHERE = {
  uniqueEnabled: true,
  uniqueReview: 'approved',
  artworkType: { in: ['image', 'object'] },
} as const satisfies Prisma.ArtworkWhereInput

/** The cap to show prices by. If it can't be read, no price shows: never one above the real cap. */
async function priceCapCents(): Promise<number> {
  const pricing = await getOriginalsPricing()
  return pricing.readFailed ? 0 : pricing.buyNowCapCents
}

const PRICE_SELECT = {
  priceCents: true,
  buyNowShown: true,
  originalStatus: true,
} as const satisfies Prisma.ArtworkSelect

const SIZE_SELECT = {
  heightCm: true,
  widthCm: true,
  depthCm: true,
} as const satisfies Prisma.ArtworkSelect

/** The original of one artwork, for its page and the 3D room's window; null unless it's approved. */
export async function getPublicOriginal(artworkId: string): Promise<PublicOriginal | null> {
  const [row, capCents] = await Promise.all([
    prisma.artwork.findFirst({
      where: { id: artworkId, ...ORIGINAL_ON_SALE_WHERE },
      select: {
        ...PRICE_SELECT,
        ...SIZE_SELECT,
        artworkType: true,
        framedHeightCm: true,
        framedWidthCm: true,
        framedDepthCm: true,
        weightKg: true,
        packingType: true,
        displayCare: true,
        conditionNote: true,
        shipFromAddress: true,
        user: { select: { pickupAddress: true } },
      },
    }),
    priceCapCents(),
  ])
  if (!row) return null

  const { answers, condition } = splitCondition(readAnswers(row.displayCare))
  const lines = careLines({
    artworkType: row.artworkType,
    packingType: isPackingType(row.packingType) ? row.packingType : null,
    answers,
  })
  const isSignature = ({ title }: { title: string }) => title === 'Signature'
  return {
    status: originalStatusOf(row.originalStatus),
    priceCents: publicPriceCents(row, capCents),
    size: { heightCm: row.heightCm, widthCm: row.widthCm, depthCm: row.depthCm },
    framed:
      row.framedHeightCm && row.framedWidthCm
        ? {
            heightCm: row.framedHeightCm,
            widthCm: row.framedWidthCm,
            depthCm: row.framedDepthCm,
          }
        : null,
    weightKg: row.weightKg,
    care: lines.filter((line) => !isSignature(line)),
    signature: lines.find(isSignature)?.text ?? null,
    condition: CONDITIONS.find(({ id }) => id === condition)?.label ?? null,
    conditionNote: condition === 'condition_marks' ? row.conditionNote : null,
    shipsFrom: placeOf(row.shipFromAddress ?? row.user.pickupAddress),
  }
}

/** The city and the country, all a visitor ever reads of an address (owner, 13 Dec). */
function placeOf(address: Prisma.JsonValue): string | null {
  // Written only through parsePickupAddress.
  const { city, country } = (address ?? {}) as Partial<PickupAddress>
  return city && country ? `${city}, ${getCountryName(country)}` : null
}

/** Every approved original by a published artist: Available, then Reserved, then Sold, newest first. */
export async function getOriginalsOnSale(): Promise<OriginalCard[]> {
  const [rows, capCents, rates, printsPaused] = await Promise.all([
    prisma.artwork.findMany({
      where: { ...ORIGINAL_ON_SALE_WHERE, user: { published: true } },
      orderBy: [{ uniqueApprovedAt: 'desc' }, { id: 'asc' }],
      select: {
        ...PRICE_SELECT,
        ...SIZE_SELECT,
        ...SALE_SELECT,
        id: true,
        slug: true,
        title: true,
        name: true,
        author: true,
        year: true,
        technique: true,
        imageUrl: true,
        artworkType: true,
        user: { select: { name: true, lastName: true } },
      },
    }),
    priceCapCents(),
    getGalleryCommissionRates(),
    getPurchasesPaused(),
  ])
  return rows
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title || row.name,
      artistName: row.author?.trim() || `${row.user.name} ${row.user.lastName}`.trim(),
      artistLastName: row.user.lastName,
      year: row.year,
      imageUrl: row.imageUrl,
      originalWidth: row.originalWidth,
      originalHeight: row.originalHeight,
      medium: plainParagraphsOf(row.technique ?? '')[0] ?? null,
      size: { heightCm: row.heightCm, widthCm: row.widthCm, depthCm: row.depthCm },
      status: originalStatusOf(row.originalStatus),
      priceCents: publicPriceCents(row, capCents),
      // Objects are never prints.
      hasPrint:
        !printsPaused &&
        row.artworkType === 'image' &&
        saleFromRow(row, rates)?.minPriceCents != null,
    }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
}
