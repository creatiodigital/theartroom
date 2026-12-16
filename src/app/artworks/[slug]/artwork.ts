import { cache } from 'react'

import { COMMERCE_SELECT } from '@/lib/editions/artworkCommerce'
import { saleFromRow } from '@/lib/editions/artworkSale'
import { LIVE_VARIANT_WHERE } from '@/lib/editions/printable'
import prisma from '@/lib/prisma'
import type { artworkJsonLd } from '@/lib/seo/artworkSeo'
import { getGalleryCommissionRates } from '@/lib/settings'
import type { PublicOriginal } from '@/lib/uniqueSales/publicOriginal'
import { getPublicOriginal } from '@/lib/uniqueSales/publicOriginals'

/**
 * What an artwork's page and its original's page (./original) both read. A work sold both ways has
 * one page each (owner, 2026-12-14: originals and prints are never mixed for buyers).
 */

// Wrapped in React's per-request `cache()` so generateMetadata and the page
// share one query. It lives for the duration of a single request only —
// nothing is kept between visits.
export const getArtwork = cache((slug: string) =>
  prisma.artwork.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      name: true,
      title: true,
      author: true,
      year: true,
      technique: true,
      description: true,
      imageUrl: true,
      originalWidth: true,
      originalHeight: true,
      printEnabled: true,
      printPriceCents: true,
      // An open edition's one size, if the artist set it (AR-198).
      printOptions: true,
      editionType: true,
      // An Object's own fields (docs/objects O5): its page is its own.
      artworkType: true,
      heightCm: true,
      widthCm: true,
      depthCm: true,
      weightKg: true,
      modelStatus: true,
      modelUrl: true,
      // Live variants only — a published-but-unblocked variant is paused from
      // sale and would refuse the reservation. Selected rather than counted so
      // the shape is the same one LIVE_VARIANT_WHERE guards everywhere else.
      // SALE_SELECT's own sub-select carries what `saleFromRow` needs to cost
      // the cheapest purchasable configuration; `id` rides along for the
      // remaining-numbers count below.
      limitedVariants: {
        where: LIVE_VARIANT_WHERE,
        select: { id: true, ...COMMERCE_SELECT.limitedVariants.select },
      },
      user: {
        select: {
          id: true,
          name: true,
          lastName: true,
          handler: true,
          published: true,
        },
      },
    },
  }),
)

/** The original, once approved for sale; shared as `getArtwork` is. */
export const getOriginal = cache(getPublicOriginal)

type ArtworkRow = NonNullable<Awaited<ReturnType<typeof getArtwork>>>

/** The print on sale, if any (AR-193): the same figures the page's commerce shows. Objects are never prints. */
export async function printSaleOf(artwork: ArtworkRow) {
  if (artwork.artworkType === 'object') return null
  return saleFromRow(artwork, await getGalleryCommissionRates())
}

/** What the description and the structured data are built from. */
export const seoInputOf = (
  artwork: ArtworkRow,
  sale: Awaited<ReturnType<typeof printSaleOf>>,
  original: PublicOriginal | null,
): Parameters<typeof artworkJsonLd>[0] => ({
  slug: artwork.slug,
  title: artwork.title || artwork.name,
  year: artwork.year,
  technique: artwork.technique,
  description: artwork.description,
  imageUrl: artwork.imageUrl,
  artist: { name: `${artwork.user.name} ${artwork.user.lastName}`, handler: artwork.user.handler },
  sale,
  original: original?.status,
})
