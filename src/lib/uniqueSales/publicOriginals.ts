import type { Prisma } from '@/generated/prisma'
import { SALE_SELECT, saleFromRow } from '@/lib/editions/artworkSale'
import prisma from '@/lib/prisma'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import { plainParagraphsOf } from '@/lib/richText/headingAnchors'
import { getGalleryCommissionRates, getOriginalsPricing, originalsOnSale } from '@/lib/settings'

import {
  careLines,
  CONDITIONS,
  isPackingType,
  readAnswers,
  SIGNED_TITLE,
  splitCondition,
} from './piece'
import type { PickupAddress } from './pickupAddress'
import {
  originalPath,
  publicPriceCents,
  publicStatusOf,
  STATUS_ORDER,
  type OriginalCard,
  type PublicOriginal,
} from './publicOriginal'

/**
 * Every public read of an original (docs/unique-sales UQ6). The one place that names its private
 * fields for a visitor, after checking it's approved, and turns them into what a visitor may know
 * (./publicOriginal). Nothing while originals are off for buyers (`originalsOnSale`, UQ16). Server
 * only. The caller has checked the artist is published.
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

/** What `publicPriceCents` asks, the addresses only for their country (`offerOf`). */
const PRICE_SELECT = {
  priceCents: true,
  buyNowShown: true,
  originalStatus: true,
  shipFromAddress: true,
  user: { select: { name: true, lastName: true, pickupAddress: true } },
} as const satisfies Prisma.ArtworkSelect

type PricedRow = Prisma.ArtworkGetPayload<{ select: typeof PRICE_SELECT }>

/** Its own address, if it has one, before the artist's. Written only through parsePickupAddress. */
const addressOf = (row: PricedRow) =>
  (row.shipFromAddress ?? row.user.pickupAddress ?? {}) as Partial<PickupAddress>

const offerOf = (row: PricedRow, capCents: number) => {
  const piece = { ...row, shipsFromCountry: addressOf(row).country ?? null }
  return {
    status: publicStatusOf(piece, capCents),
    priceCents: publicPriceCents(piece, capCents),
  }
}

const SIZE_SELECT = {
  heightCm: true,
  widthCm: true,
  depthCm: true,
} as const satisfies Prisma.ArtworkSelect

/**
 * The original of one artwork, for its page and the 3D room's window; null unless it's approved,
 * and while originals are off for buyers.
 */
export async function getPublicOriginal(artworkId: string): Promise<PublicOriginal | null> {
  if (!(await originalsOnSale())) return null
  const [row, capCents] = await Promise.all([
    prisma.artwork.findFirst({
      where: { id: artworkId, ...ORIGINAL_ON_SALE_WHERE },
      select: {
        ...PRICE_SELECT,
        ...SIZE_SELECT,
        artworkType: true,
        weightKg: true,
        packingType: true,
        displayCare: true,
        conditionNote: true,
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
  const isSignature = ({ title }: { title: string }) => title === SIGNED_TITLE
  return {
    ...offerOf(row, capCents),
    size: { heightCm: row.heightCm, widthCm: row.widthCm, depthCm: row.depthCm },
    weightKg: row.weightKg,
    care: lines.filter((line) => !isSignature(line)),
    signature: lines.find(isSignature)?.text ?? null,
    condition: CONDITIONS.find(({ id }) => id === condition)?.label ?? null,
    conditionNote: row.conditionNote,
    shipsFrom: placeOf(addressOf(row)),
  }
}

/** The city and the country, all a visitor ever reads of an address (owner, 13 Dec). */
function placeOf({ city, country }: Partial<PickupAddress>): string | null {
  return city && country ? `${city}, ${getCountryName(country)}` : null
}

/**
 * Every approved original by a published artist, in `STATUS_ORDER`, newest first; none while
 * originals are off for buyers.
 */
export async function getOriginalsOnSale(): Promise<OriginalCard[]> {
  if (!(await originalsOnSale())) return []
  const [rows, capCents, rates] = await Promise.all([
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
      },
    }),
    priceCapCents(),
    getGalleryCommissionRates(),
  ])
  return rows
    .map((row) => ({
      id: row.id,
      // Objects are never prints.
      href: originalPath(row.slug, row.artworkType === 'image' && saleFromRow(row, rates) !== null),
      title: row.title || row.name,
      artistName: row.author?.trim() || `${row.user.name} ${row.user.lastName}`.trim(),
      artistLastName: row.user.lastName,
      year: row.year,
      imageUrl: row.imageUrl,
      originalWidth: row.originalWidth,
      originalHeight: row.originalHeight,
      medium: plainParagraphsOf(row.technique ?? '')[0] ?? null,
      size: { heightCm: row.heightCm, widthCm: row.widthCm, depthCm: row.depthCm },
      ...offerOf(row, capCents),
    }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
}
