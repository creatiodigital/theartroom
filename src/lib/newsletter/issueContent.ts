import type { Prisma } from '@/generated/prisma'
import prisma from '@/lib/prisma'
import { metaTextOf } from '@/lib/seo/metaText'
import { artistDisplayName } from '@/utils/artistDisplayName'

import type { ArtistFacts, ExhibitionFacts, NewsletterBlock, WorkFacts } from './blocks'

/**
 * What an issue's exhibitions, works and artists say, read from the site (docs/newsletter N5). Only
 * what any visitor can see: published exhibitions, published artists, works shown on the
 * exhibition's page. Anything else (unpublished, deleted) reads as missing and stays out of the email.
 */

const BIO_LENGTH = 220

const PUBLIC_EXHIBITION = {
  published: true,
  user: { userType: { notIn: ['admin', 'superAdmin'] } },
} satisfies Prisma.ExhibitionWhereInput

const EXHIBITION_SELECT = {
  id: true,
  mainTitle: true,
  url: true,
  featuredImageUrl: true,
  startDate: true,
  endDate: true,
  user: { select: { name: true, lastName: true, handler: true } },
} satisfies Prisma.ExhibitionSelect

type ExhibitionRow = {
  mainTitle: string
  url: string
  featuredImageUrl: string | null
  startDate: Date | null
  endDate: Date | null
  user: { name: string; lastName: string; handler: string }
}

const day = (date: Date | null) =>
  date?.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) ?? null

const exhibitionFacts = (row: ExhibitionRow): ExhibitionFacts => ({
  title: row.mainTitle,
  artist: artistDisplayName(row.user),
  dates: [day(row.startDate), day(row.endDate)].filter(Boolean).join(' – ') || null,
  imageUrl: row.featuredImageUrl,
  href: `/exhibitions/${encodeURIComponent(row.user.handler)}/${encodeURIComponent(row.url)}`,
})

/** The works the exhibition's own page shows, in its order, for the Works block. */
const PAGE_WORKS = {
  where: {
    showOnPage: true,
    artwork: {
      hiddenFromExhibition: false,
      artworkType: { in: ['image', 'object'] },
      imageUrl: { not: null },
    },
  },
  select: {
    pageOrder: true,
    artwork: { select: { id: true, title: true, slug: true, imageUrl: true } },
  },
  orderBy: [{ pageOrder: { sort: 'asc', nulls: 'last' } }, { artwork: { order: 'asc' } }],
} satisfies Prisma.Exhibition$exhibitionArtworksArgs

type WorkRow = {
  artwork: { id: string; title: string; slug: string; imageUrl: string | null }
}

const workFacts = ({ artwork }: WorkRow): WorkFacts => ({
  id: artwork.id,
  title: artwork.title,
  imageUrl: artwork.imageUrl ?? '',
  href: `/artworks/${encodeURIComponent(artwork.slug)}`,
})

/** The current exhibitions on the site, newest first: the welcome email's cards. */
export async function currentExhibitions(take: number): Promise<ExhibitionFacts[]> {
  const rows = await prisma.exhibition.findMany({
    where: { ...PUBLIC_EXHIBITION, status: 'current' },
    select: EXHIBITION_SELECT,
    orderBy: { createdAt: 'desc' },
    take,
  })
  return rows.map(exhibitionFacts)
}

export type ResolvedBlock = { id: string } & (
  | Exclude<NewsletterBlock, { type: 'exhibition' | 'works' | 'artist' }>
  | { type: 'exhibition'; facts: ExhibitionFacts }
  | { type: 'works'; facts: WorkFacts[] }
  | { type: 'artist'; facts: ArtistFacts }
)

/** The blocks with what they say today (or said when sent). Missing picks are left out. */
export async function resolveBlocks(blocks: NewsletterBlock[]): Promise<ResolvedBlock[]> {
  const exhibitionIds = blocks.flatMap((b) =>
    (b.type === 'exhibition' || b.type === 'works') && !b.sent && b.exhibitionId
      ? [b.exhibitionId]
      : [],
  )
  const artistIds = blocks.flatMap((b) =>
    b.type === 'artist' && !b.sent && b.artistId ? [b.artistId] : [],
  )
  const [exhibitions, artists] = await Promise.all([
    exhibitionIds.length
      ? prisma.exhibition.findMany({
          where: { id: { in: exhibitionIds }, ...PUBLIC_EXHIBITION },
          select: { ...EXHIBITION_SELECT, exhibitionArtworks: PAGE_WORKS },
        })
      : [],
    artistIds.length
      ? prisma.user.findMany({
          where: { id: { in: artistIds }, userType: 'artist', published: true },
          select: {
            id: true,
            name: true,
            lastName: true,
            handler: true,
            biography: true,
            profileImageUrl: true,
          },
        })
      : [],
  ])

  return blocks.flatMap((block): ResolvedBlock[] => {
    switch (block.type) {
      case 'exhibition': {
        const row = exhibitions.find((e) => e.id === block.exhibitionId)
        const facts = block.sent ?? (row && exhibitionFacts(row))
        return facts ? [{ id: block.id, type: 'exhibition', facts }] : []
      }
      case 'works': {
        const rows = exhibitions.find((e) => e.id === block.exhibitionId)?.exhibitionArtworks ?? []
        const facts =
          block.sent ??
          block.artworkIds.flatMap((id) => {
            const row = rows.find((r) => r.artwork.id === id)
            return row ? [workFacts(row)] : []
          })
        return facts.length ? [{ id: block.id, type: 'works', facts }] : []
      }
      case 'artist': {
        const row = artists.find((a) => a.id === block.artistId)
        const facts =
          block.sent ??
          (row && {
            name: artistDisplayName(row),
            line: metaTextOf(row.biography, BIO_LENGTH),
            imageUrl: row.profileImageUrl,
            href: `/artists/${encodeURIComponent(row.handler)}`,
          })
        return facts ? [{ id: block.id, type: 'artist', facts }] : []
      }
      default:
        return [block]
    }
  })
}

/** The blocks with what they say now kept on them, for an issue going out. */
export async function freezeBlocks(blocks: NewsletterBlock[]): Promise<NewsletterBlock[]> {
  const resolved = new Map((await resolveBlocks(blocks)).map((block) => [block.id, block]))
  return blocks.flatMap((block): NewsletterBlock[] => {
    const now = resolved.get(block.id)
    if (!now) return []
    if (block.type === 'exhibition' && now.type === 'exhibition')
      return [{ ...block, sent: now.facts }]
    if (block.type === 'works' && now.type === 'works') return [{ ...block, sent: now.facts }]
    if (block.type === 'artist' && now.type === 'artist') return [{ ...block, sent: now.facts }]
    return [block]
  })
}

export type PickableExhibition = ExhibitionFacts & {
  id: string
  artistId: string
  works: WorkFacts[]
}
export type PickableArtist = { id: string; name: string; imageUrl: string | null }

/** Everything the editor can pick from: the public exhibitions with their works, and the artists. */
export async function pickableContent(): Promise<{
  exhibitions: PickableExhibition[]
  artists: PickableArtist[]
}> {
  const [exhibitions, artists] = await Promise.all([
    prisma.exhibition.findMany({
      where: PUBLIC_EXHIBITION,
      select: { ...EXHIBITION_SELECT, userId: true, exhibitionArtworks: PAGE_WORKS },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.findMany({
      where: { userType: 'artist', published: true },
      select: { id: true, name: true, lastName: true, profileImageUrl: true },
      orderBy: { name: 'asc' },
    }),
  ])
  return {
    exhibitions: exhibitions.map((row) => ({
      id: row.id,
      artistId: row.userId,
      ...exhibitionFacts(row),
      works: row.exhibitionArtworks.map(workFacts),
    })),
    artists: artists.map((row) => ({
      id: row.id,
      name: artistDisplayName(row),
      imageUrl: row.profileImageUrl,
    })),
  }
}
