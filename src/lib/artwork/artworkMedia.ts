import type { Prisma } from '@/generated/prisma'
import prisma from '@/lib/prisma'
import { originalsOnSale } from '@/lib/settings'

import type { ArtworkMediaItem } from './artworkMediaTypes'

// Re-exported so server callers keep a single import, while client components
// take the same names from `artworkMediaTypes` and never reach Prisma.
export {
  MAX_ARTWORK_MEDIA,
  MAX_ARTWORK_MEDIA_VIDEOS,
  mediaLimitsFor,
  type ArtworkMediaItem,
  type ArtworkMediaLimits,
} from './artworkMediaTypes'

/**
 * Ordered media for one artwork. `order` first, then insertion time so a batch
 * uploaded at the same position keeps a stable, predictable sequence rather
 * than shuffling between requests.
 */
export const getArtworkMedia = (artworkId: string): Promise<ArtworkMediaItem[]> =>
  findMedia({ artworkId })

/**
 * What a visitor sees of it. A labeled photo of an image (Front, Back…) shows the original
 * (docs/unique-sales UQ4), added by its artist before anyone approved it: only once it's on sale,
 * and while originals are on sale to buyers (UQ16). The gallery's own media has no label, and an
 * Object's photos are its page.
 */
export const getPublicArtworkMedia = async (artworkId: string): Promise<ArtworkMediaItem[]> =>
  findMedia({
    artworkId,
    OR: [
      { role: null },
      { artwork: { artworkType: 'object' } },
      // `isOriginalOnSale`
      ...((await originalsOnSale())
        ? [{ artwork: { uniqueEnabled: true, uniqueReview: 'approved' } }]
        : []),
    ],
  })

async function findMedia(where: Prisma.ArtworkMediaWhereInput): Promise<ArtworkMediaItem[]> {
  const rows = await prisma.artworkMedia.findMany({
    where,
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      kind: true,
      url: true,
      width: true,
      height: true,
      caption: true,
      role: true,
    },
  })

  // `kind` is a string column; anything unrecognized is dropped rather than
  // rendered as a broken element.
  return rows.flatMap((r) =>
    r.kind === 'image' || r.kind === 'video' ? [{ ...r, kind: r.kind as 'image' | 'video' }] : [],
  )
}
