import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { isBakeRecord } from '@/lib/bake/bakeRecord'
import prisma from '@/lib/prisma'

import type { StageEventSummary } from './overview'
import { displayStage, type DisplayStage, type Stage, type StageEventKind } from './stages'

/** Everything the admin's review page shows (review-admin, production-admin.dc.html). Server only. */
export type ExhibitionReview = {
  id: string
  mainTitle: string
  url: string
  stage: Stage
  display: DisplayStage
  stageChangedAt: string | null
  published: boolean
  publishedAt: string | null
  hasPendingChanges: boolean
  updatedAt: string
  artist: { id: string; name: string; lastName: string; handler: string; published: boolean }
  gallerist: { id: string; name: string; lastName: string } | null
  /** Works on the page, by kind ("11 images, 2 texts, 1 sound"). */
  kinds: Record<string, number>
  artworkCount: number
  placedCount: number
  sectionCount: number
  hasIntro: boolean
  /** null = not a baked space; else baked (and reviewed) or not. */
  bake: { baked: boolean; reviewed: boolean } | null
  /** 3D objects on its floor and how many have a model in the room (G4 adds raw scans). */
  objects: { total: number; ready: number }
  events: StageEventSummary[]
  lastEvent: StageEventSummary | null
}

export async function loadExhibitionReview(id: string): Promise<ExhibitionReview | null> {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id },
    select: {
      id: true,
      mainTitle: true,
      url: true,
      spaceId: true,
      stage: true,
      stageChangedAt: true,
      published: true,
      publishedAt: true,
      hasPendingChanges: true,
      updatedAt: true,
      description: true,
      shortDescription: true,
      bake: true,
      user: {
        select: {
          id: true,
          name: true,
          lastName: true,
          handler: true,
          published: true,
          managedBy: { select: { id: true, name: true, lastName: true } },
        },
      },
      stageEvents: {
        orderBy: { createdAt: 'asc' },
        select: { kind: true, byName: true, byRole: true, createdAt: true, note: true },
      },
      exhibitionArtworks: {
        select: {
          showOnPage: true,
          wallId: true,
          artwork: { select: { artworkType: true, modelStatus: true } },
        },
      },
      _count: { select: { sections: true } },
    },
  })
  if (!exhibition) return null

  const onPage = exhibition.exhibitionArtworks.filter((ea) => ea.showOnPage)
  const kinds: Record<string, number> = {}
  for (const ea of onPage) kinds[ea.artwork.artworkType] = (kinds[ea.artwork.artworkType] ?? 0) + 1
  const objects = exhibition.exhibitionArtworks.filter((ea) => ea.artwork.artworkType === 'object')
  const events = exhibition.stageEvents.map((e) => ({
    kind: e.kind as StageEventKind,
    byName: e.byName,
    byRole: e.byRole,
    at: e.createdAt.toISOString(),
    note: e.note,
  }))
  const bake = isBakeRecord(exhibition.bake) ? exhibition.bake : null

  return {
    id: exhibition.id,
    mainTitle: exhibition.mainTitle,
    url: exhibition.url,
    stage: exhibition.stage,
    display: displayStage(exhibition),
    stageChangedAt: exhibition.stageChangedAt?.toISOString() ?? null,
    published: exhibition.published,
    publishedAt: exhibition.publishedAt?.toISOString() ?? null,
    hasPendingChanges: exhibition.hasPendingChanges,
    updatedAt: exhibition.updatedAt.toISOString(),
    artist: {
      id: exhibition.user.id,
      name: exhibition.user.name,
      lastName: exhibition.user.lastName,
      handler: exhibition.user.handler,
      published: exhibition.user.published,
    },
    gallerist: exhibition.user.managedBy,
    kinds,
    artworkCount: onPage.length,
    placedCount: exhibition.exhibitionArtworks.filter((ea) => ea.wallId !== null).length,
    sectionCount: exhibition._count.sections,
    hasIntro: Boolean(exhibition.shortDescription?.trim() || exhibition.description?.trim()),
    bake: isBakedSpace(exhibition.spaceId)
      ? { baked: Boolean(bake), reviewed: Boolean(bake?.reviewedAt) }
      : null,
    objects: {
      total: objects.length,
      ready: objects.filter((ea) => ea.artwork.modelStatus === 'ready').length,
    },
    events,
    lastEvent: events[events.length - 1] ?? null,
  }
}
