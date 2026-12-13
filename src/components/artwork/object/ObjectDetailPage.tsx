import { ArtworkBelowTheWork } from '@/components/artwork/detail/ArtworkBelowTheWork'
import type { ArtworkNeighbors } from '@/components/artwork/detail/ArtworkDetailBody'
import { ArtworkTechnique } from '@/components/artwork/detail/ArtworkRichText'
import { OriginalFacts, pieceIn3D, RealSize } from '@/components/artwork/original'
import { PageLayout } from '@/components/ui/PageLayout'
import type { ArtworkMediaItem } from '@/lib/artwork/artworkMediaTypes'
import { isObjectMediaRole, OBJECT_MEDIA_ROLE_LABEL } from '@/lib/artwork/objectArtwork'
import type { PublicArtistArtwork } from '@/lib/queries/getPublicArtistByHandler'
import { isRichTextEmpty } from '@/lib/textUtils'
import type { PublicOriginal } from '@/lib/uniqueSales/publicOriginal'

import detail from '@/components/artwork/detail/ArtworkDetail.module.scss'
import {
  ObjectDetailBody,
  type ObjectPageArtwork,
  type ObjectPhoto,
  type PiecePrint,
} from './ObjectDetailBody'

export type ObjectPageData = ObjectPageArtwork & {
  /** 'object', or 'image' for a work whose original is for sale. */
  artworkType: string
  technique: string | null
  description: string | null
}

/**
 * An Object's artwork page: the image artwork page (docs/objects O5b): the gray box (3D model,
 * cover, then the photos, with their tiles in the info column; owner, 2026-11-25) and the info
 * column, then what follows every artwork, unchanged: About the work, the videos and reels in the
 * editor's order as the image page's carousel, More by the artist. Anyone can explore it fully
 * without the 3D room.
 *
 * A work whose original is for sale has this page too (docs/unique-sales UQ6), with its facts and its
 * real size under the two columns. An image's unlabeled media stays in the gallery below: only its
 * labeled photos (Front, Back…) are views of the original.
 */
export type ObjectPageProps = {
  artwork: ObjectPageData
  artist: { name: string; lastName: string; handler: string }
  media: ArtworkMediaItem[]
  more: PublicArtistArtwork[]
  neighbors?: ArtworkNeighbors | null
  /** Its original, once approved for sale. */
  original?: PublicOriginal | null
  /** The print of an image whose original is for sale. */
  print?: PiecePrint | null
  /** `room`: inside the 3D room's overlay. */
  surface?: 'page' | 'room'
}

export function ObjectDetailPage(props: ObjectPageProps) {
  return (
    <PageLayout>
      <div className={detail.standaloneContent}>
        <ObjectPageContent {...props} />
      </div>
    </PageLayout>
  )
}

/** The page's content, without the site's frame: the artwork page, and the 3D room's window. */
export function ObjectPageContent({
  artwork,
  artist,
  media,
  more,
  neighbors,
  original = null,
  print = null,
  surface = 'page',
}: ObjectPageProps) {
  const isObject = artwork.artworkType === 'object'
  const isView = (m: ArtworkMediaItem) => m.kind === 'image' && (isObject || m.role !== null)
  const photos: ObjectPhoto[] = media
    .filter((m) => isView(m) && m.url)
    .map((m) => ({
      id: m.id,
      url: m.url,
      width: m.width,
      height: m.height,
      label: isObjectMediaRole(m.role) ? OBJECT_MEDIA_ROLE_LABEL[m.role] : null,
      caption: m.caption,
    }))
  const in3D = pieceIn3D({
    isObject,
    modelUrl: artwork.model?.url ?? null,
    imageUrl: artwork.imageUrl,
    size: artwork,
    framed: original?.framed ?? null,
  })
  return (
    <>
      <ObjectDetailBody
        artwork={artwork}
        artist={artist}
        photos={photos}
        neighbors={neighbors}
        original={original}
        print={print}
        in3D={in3D}
        surface={surface}
        technique={
          isRichTextEmpty(artwork.technique) ? null : (
            <ArtworkTechnique technique={artwork.technique!} />
          )
        }
      />
      {original && (
        <>
          <OriginalFacts original={original} />
          <RealSize
            size={original.size}
            framed={original.framed}
            imageUrl={isObject ? null : artwork.imageUrl}
            piece={in3D}
          />
        </>
      )}
      <ArtworkBelowTheWork
        description={artwork.description}
        media={media.filter((m) => !isView(m))}
        more={more}
        artist={artist}
      />
    </>
  )
}
