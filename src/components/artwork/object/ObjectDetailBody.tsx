'use client'

import { useState, type ReactNode } from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import c from 'classnames'

import type { ArtworkNeighbors } from '@/components/artwork/detail/ArtworkDetailBody'
import { ArtworkInfoColumn } from '@/components/artwork/detail/ArtworkInfoColumn'
import { ArtworkInquire } from '@/components/artwork/detail/ArtworkInquire'
import {
  ArtworkViews,
  ViewTileMarked,
  ViewTilePhoto,
  ViewTilePicture,
} from '@/components/artwork/detail/ArtworkViews'
import { SHOW_NEIGHBOR_ARROWS } from '@/components/artwork/detail/neighborArrows'
import { useViewsStrip } from '@/components/artwork/detail/useViewsStrip'
import { BuyPrint, OriginalNotes, OriginalOffer } from '@/components/artwork/original'
import { ModelViewer } from '@/components/objects/ModelViewer'
import { Button } from '@/components/ui/Button'
import { InquireSidebar } from '@/components/ui/InquireSidebar'
import { usePurchasesPaused } from '@/hooks/usePurchasesPaused'
import { track } from '@/lib/analytics/track'
import { formatObjectSize, formatWeight } from '@/lib/units/format'
import { useUnits } from '@/lib/units/UnitsProvider'
import { SITE_URL } from '@/lib/siteUrl'
import {
  artworkPath,
  originalPath,
  type InquiryAbout,
  type PublicOriginal,
} from '@/lib/uniqueSales/publicOriginal'

import detail from '@/components/artwork/detail/ArtworkDetail.module.scss'
import styles from './ObjectDetail.module.scss'

export type ObjectPageArtwork = {
  id: string
  slug: string
  name: string
  title: string | null
  author: string | null
  year: string | null
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
  weightKg: number | null
  /** The cover. */
  imageUrl: string | null
  originalWidth: number | null
  originalHeight: number | null
  /** The ready 3D model, if any (docs/objects O4). */
  model: { url: string } | null
}

/** The print of a work whose original is for sale, on its own page; an Object never has one. */
export type PiecePrint = { soldOut: boolean }

/** One of the Object's photos, shown in the box after the cover. */
export type ObjectPhoto = {
  id: string
  url: string
  width: number | null
  height: number | null
  /** "Front", "In a room"…, or null. */
  label: string | null
  caption: string | null
}

/**
 * The top of an Object's artwork page: the image artwork page (docs/objects O5b, owner 2026-11-25:
 * "The differences: a 3D viewer and a cover. The rest SHOULD BE the same"). The gray box holds the
 * cover, the photos (owner, 2026-11-25: "add them to the top carousel, and thumbnails on the side
 * bar"), then the 3D model when it is ready ("Make the 3D view last"); the image page's view tiles
 * switch between them, as soon as there are two. The info column is the image page's: Inquire under
 * the year's divider, the materials and the size, then the tiles.
 *
 * Also the page of any original for sale (docs/unique-sales UQ6), a painting as much as an Object:
 * then the original's offer leads, and the views are the original's own photos; only an Object's
 * uploaded model is shown in 3D (owner, 2026-12-14: "Artist's real photos will suffice"). Its print
 * has its own page, one button away (never mixed).
 */
export function ObjectDetailBody({
  artwork,
  artist,
  photos = [],
  original = null,
  print = null,
  technique,
  neighbors,
  surface = 'page',
}: {
  artwork: ObjectPageArtwork
  artist: { name: string; lastName: string; handler: string }
  /** The photos, in the editor's order (the cover is not one of them). */
  photos?: ObjectPhoto[]
  /** Its original, once approved for sale. */
  original?: PublicOriginal | null
  print?: PiecePrint | null
  /** The materials, already rendered (ArtworkTechnique); null when there are none. */
  technique: ReactNode
  neighbors?: ArtworkNeighbors | null
  /** `room`: inside the 3D room's overlay (no site header above it). */
  surface?: 'page' | 'room'
}) {
  const { unit } = useUnits()
  const [inquireOpen, setInquireOpen] = useState(false)
  const [about, setAbout] = useState<InquiryAbout>()
  const [resetKey, setResetKey] = useState(0)
  const purchasesPaused = usePurchasesPaused()
  const printOnSale = print !== null && !print.soldOut && !purchasesPaused

  const title = artwork.title || artwork.name || 'Artwork'
  const author = artwork.author || `${artist.name} ${artist.lastName}`.trim()
  const shareUrl = `${SITE_URL}${originalPath(artwork.slug, print !== null)}`

  const size = formatObjectSize(artwork, unit)
  const weight = artwork.weightKg ? formatWeight(artwork.weightKg) : null
  const sizeLine = [size, weight].filter(Boolean).join(' · ')

  const openInquire = (subject?: InquiryAbout) => {
    track('inquire_open', {
      item_id: artwork.slug,
      surface,
      for_sale: printOnSale || original?.status === 'available' || original?.status === 'reserved',
    })
    setAbout(subject)
    setInquireOpen(true)
  }

  // As an image work's picture: a portrait cover gets the taller box (4:5 on phones).
  const isPortrait =
    !!artwork.originalWidth &&
    !!artwork.originalHeight &&
    artwork.originalHeight / artwork.originalWidth > 1.05

  const cover = artwork.imageUrl ? (
    <img
      src={artwork.imageUrl}
      alt={title}
      width={artwork.originalWidth ?? undefined}
      height={artwork.originalHeight ?? undefined}
      className={detail.fit}
      decoding="async"
    />
  ) : null

  const three = artwork.model ? (
    <div className={styles.three}>
      <ModelViewer
        url={artwork.model.url}
        tone="light"
        resetKey={resetKey}
        className={styles.viewer}
      />
      <Button
        variant="bare"
        label="Reset view"
        className={styles.reset}
        onClick={() => setResetKey((k) => k + 1)}
      />
    </div>
  ) : null

  // The views in the box, in order: the cover, the photos, then the 3D model (owner, 2026-11-25:
  // "Make the 3D view last"; the page opens on the cover). The model only starts once its view is
  // picked or swiped to: no 3D canvas until a visitor asks for it (also in the 3D room's window).
  const leading = cover ? 1 : 0
  const threeIndex = leading + photos.length
  const strip = useViewsStrip(threeIndex + (three ? 1 : 0))
  const views: { key: string; label: string; tile: ReactNode; slide: ReactNode }[] = [
    ...(cover && artwork.imageUrl
      ? [
          {
            key: 'cover',
            label: 'Cover',
            tile: <ViewTilePicture src={artwork.imageUrl} />,
            slide: cover,
          },
        ]
      : []),
    ...photos.map((photo, i) => {
      const name = photo.label ?? photo.caption ?? `Photo ${i + 1}`
      return {
        key: photo.id,
        label: name,
        tile: <ViewTilePhoto src={photo.url} />,
        slide: (
          <img
            src={photo.url}
            alt={`${title}: ${name}`}
            width={photo.width ?? undefined}
            height={photo.height ?? undefined}
            className={detail.fit}
            loading={strip.wanted.has(leading + i) ? 'eager' : 'lazy'}
            decoding="async"
          />
        ),
      }
    }),
    ...(three
      ? [
          {
            key: '3d',
            label: 'View in 3D',
            // The cover with "3D" in its corner (owner, 2026-11-25: the cube and "3D" were "not
            // very nice", then the 3D icon "horrible").
            tile: <ViewTileMarked src={artwork.imageUrl} mark="3D" />,
            slide: strip.seen.has(threeIndex) ? three : null,
          },
        ]
      : []),
  ]
  const tiles =
    views.length > 1 ? views.map(({ key, label, tile }) => ({ key, label, content: tile })) : null

  return (
    <>
      <div className={c(detail.layout, surface === 'room' && detail.layoutRoom)}>
        <ArtworkInfoColumn
          author={author}
          artistHandler={artist.handler}
          title={title}
          year={artwork.year}
          size={sizeLine ? [sizeLine] : []}
          action={
            original ? (
              <>
                <OriginalOffer original={original} onInquire={openInquire} />
                {printOnSale && <BuyPrint href={artworkPath(artwork.slug)} />}
              </>
            ) : (
              <ArtworkInquire onClick={() => openInquire()} />
            )
          }
          technique={technique}
          shareUrl={shareUrl}
        >
          {tiles && (
            <ArtworkViews
              tiles={tiles}
              label="Views of the work"
              selected={strip.index}
              onSelect={strip.show}
              layout="grid"
              className={detail.viewsGrid}
            />
          )}
          {original && <OriginalNotes original={original} />}
        </ArtworkInfoColumn>

        <div className={c(detail.imageArea, isPortrait && detail.imageAreaPortrait)}>
          {tiles ? (
            <div ref={strip.track} className={detail.viewsTrack} onScroll={strip.onScroll}>
              {views.map((view) => (
                <div key={view.key} className={detail.viewSlide}>
                  {view.slide}
                </div>
              ))}
            </div>
          ) : (
            (views[0]?.slide ?? null)
          )}

          {SHOW_NEIGHBOR_ARROWS && neighbors?.prev && (
            <Button
              variant="bare"
              href={neighbors.prev.href}
              className={c(detail.arrow, detail.arrowPrev)}
              title={neighbors.prev.title}
              aria-label={`Previous work: ${neighbors.prev.title}`}
            >
              <CaretLeft size={18} weight="light" aria-hidden />
            </Button>
          )}
          {SHOW_NEIGHBOR_ARROWS && neighbors?.next && (
            <Button
              variant="bare"
              href={neighbors.next.href}
              className={c(detail.arrow, detail.arrowNext)}
              title={neighbors.next.title}
              aria-label={`Next work: ${neighbors.next.title}`}
            >
              <CaretRight size={18} weight="light" aria-hidden />
            </Button>
          )}
        </div>

        {/* Phones: the tiles in one row, right under the box. */}
        {tiles && (
          <ArtworkViews
            tiles={tiles}
            label="Views of the work"
            selected={strip.index}
            onSelect={strip.show}
            layout="row"
            className={detail.viewsRow}
          />
        )}
      </div>

      <InquireSidebar
        isOpen={inquireOpen}
        onClose={() => setInquireOpen(false)}
        about={about}
        artwork={{
          slug: artwork.slug,
          title,
          year: artwork.year ? parseInt(artwork.year, 10) : undefined,
          artistName: author,
          imageUrl: artwork.imageUrl || '',
          presentation: null,
        }}
      />
    </>
  )
}
