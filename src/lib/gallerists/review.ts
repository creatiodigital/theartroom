import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { isBakeRecord } from '@/lib/bake/bakeRecord'
import { loadBakeFingerprint } from '@/lib/bake/loadBakeFingerprint'
import prisma from '@/lib/prisma'

import { hasRoomModel, needsOptimization } from '@/lib/objects/rawScan'

import type { StageEventSummary } from './overview'
import type { BakeFacts } from './production'
import { displayStage, type DisplayStage, type Stage, type StageEventKind } from './stages'

/**
 * The facts both status pages show (docs/gallerists G4; owner, 2026-12-04): the exhibition's
 * Objects, how many have their model in the room and which raw scans wait for optimization; the
 * light (the draft bake: made, of the room as it is now, opened to check it).
 */
export type ProductionFacts = {
  objects: {
    total: number
    ready: number
    waiting: { id: string; title: string; fileName: string | null; sizeBytes: number | null }[]
  }
  /**
   * null = not a baked space. `current`: the bake is of the room as it stands now; `reviewed`:
   * someone opened the baked room on it. Mark ready and publishing need all three.
   */
  bake: BakeFacts
}

/** What `productionFactsOf` reads, for an exhibition query's `select`. */
export const PRODUCTION_SELECT = {
  spaceId: true,
  bake: true,
  exhibitionArtworks: {
    where: { artwork: { artworkType: 'object' } },
    select: {
      artwork: {
        select: {
          id: true,
          title: true,
          modelStatus: true,
          modelUrl: true,
          modelReadyAt: true,
          rawModelUploadedAt: true,
          rawModelFileName: true,
          rawModelSizeBytes: true,
        },
      },
    },
  },
} as const

type ProductionRow = {
  spaceId: string
  bake: unknown
  exhibitionArtworks: {
    artwork: {
      id: string
      title: string | null
      modelStatus: string
      modelUrl: string | null
      modelReadyAt: Date | null
      rawModelUploadedAt: Date | null
      rawModelFileName: string | null
      rawModelSizeBytes: number | null
    }
  }[]
}

/** `fingerprint`: the room's light fingerprint now (loadBakeFingerprint), for `bake.current`. */
export function productionFactsOf(row: ProductionRow, fingerprint: string): ProductionFacts {
  const objects = row.exhibitionArtworks.map((ea) => ea.artwork)
  const bake = isBakeRecord(row.bake) ? row.bake : null
  return {
    objects: {
      total: objects.length,
      ready: objects.filter(hasRoomModel).length,
      waiting: objects.filter(needsOptimization).map((a) => ({
        id: a.id,
        title: a.title || 'Object',
        fileName: a.rawModelFileName,
        sizeBytes: a.rawModelSizeBytes,
      })),
    },
    bake: isBakedSpace(row.spaceId)
      ? {
          baked: Boolean(bake),
          current: bake?.fingerprint === fingerprint,
          reviewed: Boolean(bake?.reviewedAt),
        }
      : null,
  }
}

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
  bake: ProductionFacts['bake']
  objects: ProductionFacts['objects']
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
      stage: true,
      stageChangedAt: true,
      published: true,
      publishedAt: true,
      hasPendingChanges: true,
      updatedAt: true,
      description: true,
      shortDescription: true,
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
          artwork: { select: { artworkType: true } },
        },
      },
      _count: { select: { sections: true } },
    },
  })
  if (!exhibition) return null

  const onPage = exhibition.exhibitionArtworks.filter((ea) => ea.showOnPage)
  const kinds: Record<string, number> = {}
  for (const ea of onPage) kinds[ea.artwork.artworkType] = (kinds[ea.artwork.artworkType] ?? 0) + 1
  const events = exhibition.stageEvents.map((e) => ({
    kind: e.kind as StageEventKind,
    byName: e.byName,
    byRole: e.byRole,
    at: e.createdAt.toISOString(),
    note: e.note,
  }))
  const production = await prisma.exhibition.findUniqueOrThrow({
    where: { id },
    select: PRODUCTION_SELECT,
  })
  const { objects, bake } = productionFactsOf(production, await loadBakeFingerprint(id))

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
    bake,
    objects,
    events,
    lastEvent: events[events.length - 1] ?? null,
  }
}
