import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata } from 'next'

import { ArtworkDetailPage } from '@/components/artwork/detail'
import { ObjectDetailPage } from '@/components/artwork/object/ObjectDetailPage'
import type { ArtworkNeighbors } from '@/components/artwork/detail/ArtworkDetailBody'
import { getPublicArtworkMedia } from '@/lib/artwork/artworkMedia'
import { getPublicExhibitionByUrl } from '@/lib/queries/getPublicExhibitionByUrl'
import { getGallerySelection } from '@/lib/queries/getGallerySelection'
import { getMoreByArtist } from '@/lib/queries/getMoreByArtist'
import { getPublicArtistByHandler } from '@/lib/queries/getPublicArtistByHandler'
import { buildArtworkCommerce } from '@/lib/editions/artworkCommerce'
import { getArtworkSizes } from '@/lib/editions/artworkSizes'
import prisma from '@/lib/prisma'
import { getPrintPresentations } from '@/lib/printPresentation/getPrintPresentations'
import { artworkJsonLd, artworkMetaDescription } from '@/lib/seo/artworkSeo'
import { publicPageMetadata } from '@/lib/seo/pageMetadata'
import { movedArtworkPath } from '@/lib/seo/slugRedirects'
import { originalPath } from '@/lib/uniqueSales/publicOriginal'
import { JsonLd } from '@/components/seo/JsonLd'

import { getArtwork, getOriginal, printSaleOf, seoInputOf } from './artwork'

// Render per request and read straight from the DB so artwork edits appear
// immediately. No data cache.
export const dynamic = 'force-dynamic'

interface ArtworkPageProps {
  params: Promise<{ slug: string }>
  /**
   * `exhibition`, `artist` and `from` are set by the grid the visitor arrived
   * through. One of them is the only thing that tells this page the visitor is
   * walking a set rather than looking at one work, and which set the
   * previous/next arrows step through. `from=prints` means the gallery's own
   * selection; `artist` is a handler.
   */
  searchParams: Promise<{ exhibition?: string; artist?: string; from?: string }>
}

/**
 * Previous/next within the exhibition the visitor came from — plain links to
 * the neighboring artwork URLs, nothing else. Returns null whenever there is
 * no set to walk: no context param, an exhibition that no longer resolves, or
 * a work that isn't in it (a stale link, or one hidden from the show since).
 */
async function getExhibitionNeighbors(
  slug: string,
  exhibitionSlug: string | undefined,
): Promise<ArtworkNeighbors | null> {
  if (!exhibitionSlug) return null

  const exhibition = await getPublicExhibitionByUrl(exhibitionSlug)
  const works = exhibition?.artworks ?? []
  const index = works.findIndex((a) => a.slug === slug)
  if (index === -1) return null

  // The context has to survive the hop, or the arrows would work once and then
  // vanish on the very next page.
  const context = `?exhibition=${encodeURIComponent(exhibitionSlug)}`
  const toNeighbor = (work: (typeof works)[number] | undefined) =>
    work ? { href: `/artworks/${work.slug}${context}`, title: work.title || work.name } : null

  const prev = toNeighbor(works[index - 1])
  const next = toNeighbor(works[index + 1])
  // Nothing on either side — a one-work show. No arrows rather than two dead
  // ones.
  if (!prev && !next) return null

  return { prev, next }
}

/**
 * Previous/next within the gallery's print selection — the /prints order, which
 * is the curator's own.
 *
 * Deliberately NOT filtered by whatever the visitor had narrowed the grid to:
 * those filters never reach the URL, so the honest choice is to walk the set the
 * page is actually a selection OF. Returns null on the same terms as the
 * exhibition walker — no context, a work no longer selected, or a selection with
 * nothing either side of it.
 */
async function getPrintsNeighbors(
  slug: string,
  from: string | undefined,
): Promise<ArtworkNeighbors | null> {
  if (from !== 'prints') return null

  // Already ordered by the curator and already filtered to what a buyer can
  // complete — the exact list /prints renders, so the arrows cannot walk into a
  // work the grid does not show.
  const selection = await getGallerySelection()
  const index = selection.findIndex((c) => c.slug === slug)
  if (index === -1) return null

  const toNeighbor = (card: (typeof selection)[number] | undefined) =>
    card ? { href: `/artworks/${card.slug}?from=prints`, title: card.title || card.name } : null

  const prev = toNeighbor(selection[index - 1])
  const next = toNeighbor(selection[index + 1])
  if (!prev && !next) return null

  return { prev, next }
}

/**
 * Previous/next within one artist's featured works — the order their profile
 * grid renders, which is the artist's own.
 *
 * Same terms as the other two walkers: null for no context, an artist who no
 * longer resolves (unpublished since), a work that isn't among their featured
 * pieces, or a profile with nothing either side.
 */
async function getArtistNeighbors(
  slug: string,
  handler: string | undefined,
): Promise<ArtworkNeighbors | null> {
  if (!handler) return null

  const artist = await getPublicArtistByHandler(handler)
  const works = artist?.artworks ?? []
  const index = works.findIndex((a) => a.slug === slug)
  if (index === -1) return null

  const context = `?artist=${encodeURIComponent(handler)}`
  const toNeighbor = (work: (typeof works)[number] | undefined) =>
    work ? { href: `/artworks/${work.slug}${context}`, title: work.title || work.name } : null

  const prev = toNeighbor(works[index - 1])
  const next = toNeighbor(works[index + 1])
  if (!prev && !next) return null

  return { prev, next }
}

export async function generateMetadata({ params }: ArtworkPageProps): Promise<Metadata> {
  const { slug } = await params

  const artwork = await getArtwork(slug)

  if (!artwork || !artwork.user.published) {
    return { title: 'Artwork Not Found' }
  }

  const artistName = `${artwork.user.name} ${artwork.user.lastName}`
  const [sale, original] = await Promise.all([printSaleOf(artwork), getOriginal(artwork.id)])

  return publicPageMetadata({
    path: `/artworks/${artwork.slug}`,
    ownShareImage: true,
    title: `${artistName} | ${artwork.title}`,
    // With a print on sale this is the print's page: the original has its own.
    description: artworkMetaDescription(seoInputOf(artwork, sale, sale ? null : original)),
  })
}

const ArtworkPage = async ({ params, searchParams }: ArtworkPageProps) => {
  const { slug } = await params
  const { exhibition: exhibitionSlug, artist: artistHandler, from } = await searchParams

  const artwork = await getArtwork(slug)
  // A slug that changed with the title: on to the work's current page (AR-193), not a 404.
  if (!artwork) {
    const moved = await movedArtworkPath(slug)
    if (moved) permanentRedirect(moved)
    notFound()
  }
  // An unpublished artist is hidden everywhere public, their works included —
  // the same rule as the artist page.
  if (!artwork.user.published) notFound()

  // `printPriceCents` is pulled out rather than spread onward: it is the
  // ARTIST's cut, the pricing INPUT, and the gallery's margin is one
  // subtraction away from it. The server needs it to cost the sale; the browser
  // must never see it.
  const { user, limitedVariants, printPriceCents, printOptions, ...artworkData } = artwork

  const original = await getOriginal(artwork.id)

  // An Object (docs/objects O5): its own page, no print anything (Objects are not prints).
  if (artwork.artworkType === 'object') {
    const [media, neighbors, more] = await Promise.all([
      getPublicArtworkMedia(artwork.id),
      (async () =>
        (await getExhibitionNeighbors(slug, exhibitionSlug)) ??
        (await getArtistNeighbors(slug, artistHandler)))(),
      getMoreByArtist(user.handler, slug),
    ])
    return (
      <>
        <JsonLd data={artworkJsonLd(seoInputOf(artwork, null, original))} />
        <ObjectDetailPage
          artwork={{
            // Without the artist's cut (`printPriceCents`) and the variants: never sent to the browser.
            ...artworkData,
            model:
              artwork.modelStatus === 'ready' && artwork.modelUrl
                ? { url: artwork.modelUrl }
                : null,
          }}
          artist={user}
          media={media}
          more={more}
          neighbors={neighbors}
          original={original}
        />
      </>
    )
  }

  // Everything below depends only on the artwork row, so it is read in
  // parallel rather than one query after another.
  const [commerce, media, presentations, neighbors, availableNumberCount, more] = await Promise.all(
    [
      // The same resolved payload the exhibition modal receives, so the two
      // surfaces describe a sale identically.
      buildArtworkCommerce(artwork.id, {
        ...artworkData,
        printPriceCents,
        printOptions,
        limitedVariants,
      }),
      getPublicArtworkMedia(artwork.id),
      getPrintPresentations([artwork.id]),
      // Narrowest set first, matching the order ArtworkGrid resolves its context
      // in. Each walker returns null immediately when its own param is absent, so
      // only the one that applies costs a query.
      (async () =>
        (await getExhibitionNeighbors(slug, exhibitionSlug)) ??
        (await getArtistNeighbors(slug, artistHandler)) ??
        (await getPrintsNeighbors(slug, from)))(),
      // How many numbers are left across the live variants. Live variants can all
      // exist while every copy is gone — that is sold out, not unpurchasable, and
      // the page says so rather than offering a button the wizard would refuse.
      limitedVariants.length > 0
        ? prisma.editionNumber.count({
            where: { variantId: { in: limitedVariants.map((v) => v.id) }, state: 'available' },
          })
        : 0,
      // "More by the artist": other works from the artist's page (read only).
      getMoreByArtist(user.handler, slug),
    ],
  )

  const sizes = getArtworkSizes({ ...artworkData, printOptions, variants: limitedVariants })

  return (
    <>
      {/* The work, and its print while one is on sale (AR-193). */}
      <JsonLd
        data={artworkJsonLd(
          seoInputOf(
            artwork,
            commerce && {
              editionType: commerce.editionType,
              minPriceCents: commerce.minPriceCents,
              maxPriceCents: commerce.maxPriceCents,
            },
            commerce ? null : original,
          ),
        )}
      />
      {original && !commerce ? (
        // Only its original is for sale: this is the original's page.
        <ObjectDetailPage
          artwork={{ ...artworkData, model: null }}
          artist={user}
          media={media}
          more={more}
          neighbors={neighbors}
          original={original}
        />
      ) : (
        <ArtworkDetailPage
          artwork={{
            ...artworkData,
            liveVariantCount: limitedVariants.length,
            availableNumberCount,
            sizes,
          }}
          artist={user}
          media={media}
          commerce={commerce}
          neighbors={neighbors}
          presentation={presentations[artwork.id] ?? null}
          more={more}
          originalHref={original && originalPath(artwork.slug, true)}
        />
      )}
    </>
  )
}

export default ArtworkPage
