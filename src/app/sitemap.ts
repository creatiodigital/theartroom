import type { MetadataRoute } from 'next'

import prisma from '@/lib/prisma'
import { originalsOnSale } from '@/lib/settings'
import { getOriginalsOnSale, ORIGINAL_ON_SALE_WHERE } from '@/lib/uniqueSales/publicOriginals'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://theartroom.gallery'

// Read per request, like the pages it lists: without this, Next builds the sitemap once at deploy
// and Vercel serves that copy, so a new artwork, exhibition or artist only appeared after the next
// release.
export const dynamic = 'force-dynamic'

/**
 * Every public page a search engine should know about (AR-193). Same public rules as the pages:
 * exhibitions as /exhibitions lists them (published, not the gallery's own), artists as /artists
 * does (published artists), and the artwork pages a visitor can reach from a public page (the
 * work's artist is published, and it is featured on their page, shown on a published exhibition's
 * page, in the Prints or homepage selection, or its original is on the Originals page, which is
 * there only while originals are on sale, UQ16). Artwork
 * entries carry their image, for image search. No lastModified on the fixed pages: a date that changes on every request tells a crawler
 * nothing.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const onSale = await originalsOnSale()
  const [exhibitions, artists, artworks, originals] = await Promise.all([
    prisma.exhibition.findMany({
      where: { published: true, user: { userType: { notIn: ['admin', 'superAdmin'] } } },
      select: { url: true, updatedAt: true, user: { select: { handler: true } } },
      orderBy: { publishedAt: 'desc' },
    }),
    prisma.user.findMany({
      where: { userType: 'artist', published: true },
      select: { handler: true },
    }),
    prisma.artwork.findMany({
      where: {
        artworkType: { in: ['image', 'object'] },
        user: { published: true },
        OR: [
          { featured: true },
          { selectedPrint: { isNot: null } },
          { homePrint: { isNot: null } },
          ...(onSale ? [ORIGINAL_ON_SALE_WHERE] : []),
          {
            hiddenFromExhibition: false,
            exhibitionArtworks: { some: { showOnPage: true, exhibition: { published: true } } },
          },
        ],
      },
      select: { slug: true, imageUrl: true, updatedAt: true },
      orderBy: { createdAt: 'desc' },
    }),
    getOriginalsOnSale(),
  ])

  const staticPages: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
    ...(onSale
      ? [{ url: `${SITE_URL}/originals`, changeFrequency: 'weekly' as const, priority: 0.9 }]
      : []),
    { url: `${SITE_URL}/prints`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/exhibitions`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/artists`, changeFrequency: 'weekly', priority: 0.8 },
    ...(onSale
      ? [{ url: `${SITE_URL}/how-to-buy`, changeFrequency: 'monthly' as const, priority: 0.6 }]
      : []),
    { url: `${SITE_URL}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/contact`, changeFrequency: 'monthly', priority: 0.5 },
  ]

  const exhibitionPages: MetadataRoute.Sitemap = exhibitions.map((exhibition) => ({
    url: `${SITE_URL}/exhibitions/${exhibition.user.handler}/${exhibition.url}`,
    lastModified: exhibition.updatedAt,
    changeFrequency: 'monthly',
    priority: 0.8,
  }))

  const artistPages: MetadataRoute.Sitemap = artists.map((artist) => ({
    url: `${SITE_URL}/artists/${artist.handler}`,
    changeFrequency: 'monthly',
    priority: 0.7,
  }))

  const artworkPages: MetadataRoute.Sitemap = artworks.map((artwork) => ({
    url: `${SITE_URL}/artworks/${artwork.slug}`,
    lastModified: artwork.updatedAt,
    changeFrequency: 'monthly',
    priority: 0.7,
    ...(artwork.imageUrl && { images: [artwork.imageUrl] }),
  }))

  // The originals with a page of their own, beside their print's.
  const listed = new Set(artworkPages.map(({ url }) => url))
  const originalPages: MetadataRoute.Sitemap = originals
    .map(({ href, imageUrl }) => ({ url: `${SITE_URL}${href}`, imageUrl }))
    .filter(({ url }) => !listed.has(url))
    .map(({ url, imageUrl }) => ({
      url,
      changeFrequency: 'monthly',
      priority: 0.7,
      ...(imageUrl && { images: [imageUrl] }),
    }))

  return [...staticPages, ...exhibitionPages, ...artistPages, ...artworkPages, ...originalPages]
}
