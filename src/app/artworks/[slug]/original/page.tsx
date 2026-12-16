import { notFound, permanentRedirect, redirect } from 'next/navigation'
import type { Metadata } from 'next'

import { ObjectDetailPage } from '@/components/artwork/object/ObjectDetailPage'
import { JsonLd } from '@/components/seo/JsonLd'
import { getPublicArtworkMedia } from '@/lib/artwork/artworkMedia'
import { getMoreByArtist } from '@/lib/queries/getMoreByArtist'
import { artworkJsonLd, artworkMetaDescription } from '@/lib/seo/artworkSeo'
import { publicPageMetadata } from '@/lib/seo/pageMetadata'
import { movedArtworkPath } from '@/lib/seo/slugRedirects'
import { artworkPath, originalPath } from '@/lib/uniqueSales/publicOriginal'

import { getArtwork, getOriginal, printSaleOf, seoInputOf } from '../artwork'

// Read per request, as the artwork page.
export const dynamic = 'force-dynamic'

type OriginalPageProps = { params: Promise<{ slug: string }> }

/**
 * The original of a work that also sells as a print (owner, 2026-12-14: a page each, never mixed).
 * Sold one way only, the work has one page, its own, and this address leads there: a shared link
 * keeps working when the prints or the original come off sale.
 */
const OriginalPage = async ({ params }: OriginalPageProps) => {
  const { slug } = await params
  const artwork = await getArtwork(slug)
  if (!artwork) {
    const moved = await movedArtworkPath(slug)
    if (moved) permanentRedirect(`${moved}/original`)
    notFound()
  }
  if (!artwork.user.published) notFound()

  const [original, sale] = await Promise.all([getOriginal(artwork.id), printSaleOf(artwork)])
  if (!original || !sale) redirect(artworkPath(artwork.slug))

  // The artist's cut and the variants never reach the browser, as on the artwork page.
  const {
    user,
    limitedVariants: _variants,
    printPriceCents: _cut,
    printOptions: _options,
    ...artworkData
  } = artwork
  const [media, more] = await Promise.all([
    getPublicArtworkMedia(artwork.id),
    getMoreByArtist(user.handler, slug),
  ])
  return (
    <>
      <JsonLd
        data={artworkJsonLd({
          ...seoInputOf(artwork, null, original),
          path: originalPath(artwork.slug, true),
        })}
      />
      <ObjectDetailPage
        artwork={{ ...artworkData, model: null }}
        artist={user}
        media={media}
        more={more}
        original={original}
        print={{ soldOut: sale.minPriceCents === null }}
      />
    </>
  )
}

export async function generateMetadata({ params }: OriginalPageProps): Promise<Metadata> {
  const { slug } = await params
  const artwork = await getArtwork(slug)
  if (!artwork || !artwork.user.published) return { title: 'Artwork Not Found' }
  const original = await getOriginal(artwork.id)
  return publicPageMetadata({
    path: originalPath(artwork.slug, true),
    ownShareImage: true,
    title: `${artwork.user.name} ${artwork.user.lastName} | ${artwork.title}, the original`,
    description: artworkMetaDescription(seoInputOf(artwork, null, original)),
  })
}

export default OriginalPage
