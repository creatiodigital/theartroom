import prisma from '@/lib/prisma'

import { NEW_ASSIGNMENT_DAYS, galleristArtistsWhere } from './permissions'

/**
 * Everything a gallerist's pages show (docs/gallerists G1): herself, the artists she manages and
 * their exhibitions. Nothing else: every query here starts from `galleristArtistsWhere`. Server
 * only; GET /api/gallerist/overview returns the same object.
 */

export type GalleristArtistCard = {
  id: string
  name: string
  lastName: string
  handler: string
  profileImageUrl: string | null
  /** Her own artist account ("You"). */
  isSelf: boolean
  artworkCount: number
  exhibitionCount: number
  /** An admin gave her this artist in the last NEW_ASSIGNMENT_DAYS: "New · from {first name}". */
  newFrom: string | null
}

export type GalleristExhibitionRow = {
  id: string
  mainTitle: string
  url: string
  featuredImageUrl: string | null
  artist: { id: string; name: string; lastName: string; handler: string; isSelf: boolean }
  published: boolean
  publishedAt: string | null
  hasPendingChanges: boolean
  updatedAt: string
}

export type GalleristOverview = {
  /** Her own artist account first, then the artists she manages, by name. */
  artists: GalleristArtistCard[]
  /** Newest change first. */
  exhibitions: GalleristExhibitionRow[]
}

export async function loadGalleristOverview(galleristId: string): Promise<GalleristOverview> {
  const users = await prisma.user.findMany({
    where: galleristArtistsWhere(galleristId),
    select: {
      id: true,
      name: true,
      lastName: true,
      handler: true,
      userType: true,
      profileImageUrl: true,
      managedSince: true,
      managedAssignedById: true,
      _count: { select: { artworks: true, exhibitions: true } },
    },
    orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
  })

  // Who gave her each recently assigned artist (an admin), for "New · from …".
  const since = Date.now() - NEW_ASSIGNMENT_DAYS * 24 * 60 * 60 * 1000
  const assignerIds = [
    ...new Set(
      users
        .filter(
          (u) =>
            u.id !== galleristId &&
            u.managedSince &&
            u.managedSince.getTime() >= since &&
            u.managedAssignedById &&
            u.managedAssignedById !== galleristId,
        )
        .map((u) => u.managedAssignedById as string),
    ),
  ]
  const assigners = assignerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: assignerIds } },
        select: { id: true, name: true },
      })
    : []
  const assignerName = new Map(assigners.map((a) => [a.id, a.name]))

  const self = users.find((u) => u.id === galleristId)
  const managed = users.filter((u) => u.id !== galleristId)
  // Her own card only when she is an artist here (not a gallerist-only account, G6).
  const ordered = [...(self && self.userType === 'artist' ? [self] : []), ...managed]

  const artists: GalleristArtistCard[] = ordered.map((u) => {
    const isSelf = u.id === galleristId
    const fresh =
      !isSelf &&
      !!u.managedSince &&
      u.managedSince.getTime() >= since &&
      !!u.managedAssignedById &&
      u.managedAssignedById !== galleristId
    return {
      id: u.id,
      name: u.name,
      lastName: u.lastName,
      handler: u.handler,
      profileImageUrl: u.profileImageUrl,
      isSelf,
      artworkCount: u._count.artworks,
      exhibitionCount: u._count.exhibitions,
      newFrom: fresh ? (assignerName.get(u.managedAssignedById as string) ?? 'The Art Room') : null,
    }
  })

  const byId = new Map(artists.map((a) => [a.id, a]))
  const exhibitions = await prisma.exhibition.findMany({
    where: { userId: { in: artists.map((a) => a.id) } },
    select: {
      id: true,
      mainTitle: true,
      url: true,
      featuredImageUrl: true,
      userId: true,
      published: true,
      publishedAt: true,
      hasPendingChanges: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
  })

  return {
    artists,
    exhibitions: exhibitions.flatMap((e) => {
      const artist = byId.get(e.userId)
      if (!artist) return []
      return [
        {
          id: e.id,
          mainTitle: e.mainTitle,
          url: e.url,
          featuredImageUrl: e.featuredImageUrl,
          artist: {
            id: artist.id,
            name: artist.name,
            lastName: artist.lastName,
            handler: artist.handler,
            isSelf: artist.isSelf,
          },
          published: e.published,
          publishedAt: e.publishedAt?.toISOString() ?? null,
          hasPendingChanges: e.hasPendingChanges,
          updatedAt: e.updatedAt.toISOString(),
        },
      ]
    }),
  }
}
