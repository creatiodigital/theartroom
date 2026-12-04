import prisma from '@/lib/prisma'

import { NEW_ASSIGNMENT_DAYS, galleristArtistsWhere } from './permissions'
import { PRODUCTION_SELECT, productionFactsOf, type ProductionFacts } from './review'
import { displayStage, type DisplayStage, type Stage, type StageEventKind } from './stages'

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

/** The last move of an exhibition's review round (G2): "Sent back by Eduardo · 30 Nov" + its note. */
export type StageEventSummary = {
  kind: StageEventKind
  byName: string
  byRole: string
  at: string
  note: string | null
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
  /** The stored stage (G2) and what the chip shows. */
  stage: Stage
  display: DisplayStage
  stageChangedAt: string | null
  lastEvent: StageEventSummary | null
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
      stage: true,
      stageChangedAt: true,
      stageEvents: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { kind: true, byName: true, byRole: true, createdAt: true, note: true },
      },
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
          stage: e.stage,
          display: displayStage(e),
          stageChangedAt: e.stageChangedAt?.toISOString() ?? null,
          lastEvent: e.stageEvents[0]
            ? {
                kind: e.stageEvents[0].kind as StageEventKind,
                byName: e.stageEvents[0].byName,
                byRole: e.stageEvents[0].byRole,
                at: e.stageEvents[0].createdAt.toISOString(),
                note: e.stageEvents[0].note,
              }
            : null,
        },
      ]
    }),
  }
}

export type GalleristExhibitionDetail = GalleristExhibitionRow & {
  shortDescription: string | null
  /** Works on the exhibition's page, and how many are hung in the 3D room. */
  artworkCount: number
  placedCount: number
  /** Every move of every round, oldest first: the timeline and the notes. */
  events: StageEventSummary[]
  /** In production: the 3D objects and the light, as status only (G4). */
  production: ProductionFacts
}

/**
 * One of her exhibitions, for its status page (review-submit, review-submitted,
 * production-gallerist): null when it isn't one of her artists' (the page answers 404).
 */
export async function loadGalleristExhibition(
  galleristId: string,
  exhibitionId: string,
): Promise<GalleristExhibitionDetail | null> {
  const overview = await loadGalleristOverview(galleristId)
  const row = overview.exhibitions.find((e) => e.id === exhibitionId)
  if (!row) return null
  const detail = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: {
      ...PRODUCTION_SELECT,
      shortDescription: true,
      stageEvents: {
        orderBy: { createdAt: 'asc' },
        select: { kind: true, byName: true, byRole: true, createdAt: true, note: true },
      },
      _count: {
        select: {
          exhibitionArtworks: { where: { showOnPage: true } },
        },
      },
    },
  })
  if (!detail) return null
  const placedCount = await prisma.exhibitionArtwork.count({
    where: { exhibitionId, wallId: { not: null } },
  })
  return {
    ...row,
    shortDescription: detail.shortDescription,
    artworkCount: detail._count.exhibitionArtworks,
    placedCount,
    events: detail.stageEvents.map((e) => ({
      kind: e.kind as StageEventKind,
      byName: e.byName,
      byRole: e.byRole,
      at: e.createdAt.toISOString(),
      note: e.note,
    })),
    production: productionFactsOf(detail),
  }
}
