import { loadFloorArtworks } from '@/lib/floor/floorArtworks.server'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { isBakeRecord } from '@/lib/bake/bakeRecord'
import { fingerprintRoom } from '@/lib/bake/loadBakeFingerprint'
import { toPlacedRows } from '@/lib/exhibitionArtworkMapper'
import { roomSoundOf } from '@/lib/exhibitionSound'
import { actorFromSession, seesOwnerView, withoutPreviewToken } from '@/lib/gallerists/actor'
import { bakeClosedReason } from '@/lib/gallerists/production'
import { captureError } from '@/lib/observability/captureError'
import { getPrintPresentations } from '@/lib/printPresentation/getPrintPresentations'
import prisma from '@/lib/prisma'

// Public exhibition read (snapshot path). No data cache: read fresh so edits
// and reordering reflect immediately. The 3D scene still comes from the
// exhibition's publishedSnapshot below; only live metadata is enriched.
const getExhibition = (url: string) =>
  prisma.exhibition.findUnique({
    where: { url },
    // `previewToken` is the credential that unlocks an unpublished show, and
    // both response paths below spread this row verbatim. Without the omit,
    // every anonymous read of any published exhibition handed out a working
    // token — and publishing never clears it, so a scraped token still opens
    // the show if it is later unpublished. The preview gate re-reads the token
    // in its own scoped query, so removing it here costs that check nothing.
    omit: { previewToken: true },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          lastName: true,
          handler: true,
          biography: true,
        },
      },
      exhibitionArtworks: {
        // Placed rows only. Both branches below feed the 3D scene (the
        // snapshot branch overrides this with the frozen snapshot; the
        // legacy no-snapshot branch returns these rows as-is), and an
        // unplaced row has no wall to draw it on.
        where: { wallId: { not: null } },
        include: {
          artwork: {
            // Full public artwork shape (see ExhibitionArtworkResponse): on the
            // legacy no-snapshot path these rows feed the 3D scene directly, so
            // media/text fields must be present. Never add originalImageUrl —
            // this endpoint is public (60MB+ print master, see PUBLIC_ARTWORK_OMIT).
            select: {
              id: true,
              slug: true,
              name: true,
              title: true,
              author: true,
              year: true,
              technique: true,
              dimensions: true,
              description: true,
              imageUrl: true,
              artworkType: true,
              textContent: true,
              textContentSecond: true,
              soundUrl: true,
              videoUrl: true,
              originalWidth: true,
              originalHeight: true,
              featured: true,
              hiddenFromExhibition: true,
            },
          },
        },
      },
    },
  })

export async function GET(_req: NextRequest, context: { params: Promise<{ url: string }> }) {
  try {
    const { url } = await context.params
    const mode = _req.nextUrl.searchParams.get('mode')

    // Edit mode → always fresh data, bypass cache
    if (mode === 'edit') {
      return getEditModeResponse(url)
    }

    // Public view → fresh read
    const exhibition = await getExhibition(url)

    if (!exhibition) {
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
    }

    // --- Bake preview link (AR-161) ---
    // In a baked space a valid preview token shows the LIVE draft with its draft bake, for
    // unpublished and live exhibitions alike; visitors without the token never get here.
    // Anything else (no/wrong/disabled token, other spaces) falls through to today's answers.
    const previewParam = _req.nextUrl.searchParams.get('preview')
    if (previewParam && isBakedSpace(exhibition.spaceId)) {
      // Fresh DB read for access control — never trust the cache for this
      const fresh = await prisma.exhibition.findUnique({
        where: { url },
        select: { previewEnabled: true, previewToken: true },
      })
      if (!!fresh?.previewEnabled && !!fresh.previewToken && previewParam === fresh.previewToken) {
        return getBakePreviewResponse(exhibition)
      }
    }

    // Two switches, one gate. `published` decides whether the exhibition exists
    // publicly at all; `spacePublished` decides only whether its 3D room is
    // open. This endpoint serves the room, so either being off closes it.
    //
    // Deliberately the same gate rather than a new one: it already lets the
    // owner and any admin through, which is what makes a room taken offline
    // for repairs still reachable by the person repairing it. Do NOT add a
    // notFound() to /visit/page.tsx — it would 404 before this code runs and
    // lock the owner out of their own room.
    if (!exhibition.published || !exhibition.spacePublished) {
      let isValidPreview = false

      if (previewParam) {
        // Fresh DB read for access control — never trust the cache for this
        const fresh = await prisma.exhibition.findUnique({
          where: { url },
          select: { previewEnabled: true, previewToken: true },
        })
        isValidPreview =
          !!fresh?.previewEnabled && !!fresh?.previewToken && previewParam === fresh.previewToken
      }

      if (!isValidPreview) {
        // The owner (or whoever views as them) and admins (lib/gallerists/actor).
        if (!seesOwnerView(actorFromSession(await auth()), exhibition.userId)) {
          return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
        }
      }
    }

    // --- Draft/Publish logic ---
    const snapshot = exhibition.publishedSnapshot as Record<string, unknown> | null

    // Serve snapshot for published exhibitions OR valid preview requests
    const isValidPreviewRequest = !exhibition.published && _req.nextUrl.searchParams.get('preview')
    if ((exhibition.published || isValidPreviewRequest) && snapshot) {
      // Frozen snapshot data → return snapshot (same for published and preview)
      const snapshotExhibition = snapshot.exhibition as Record<string, unknown>
      const snapshotArtworks = snapshot.artworks as Array<Record<string, unknown>>

      // Reconstruct the response shape from the snapshot
      // Enrich snapshot artworks with live metadata so edits reflect immediately
      const snapshotArtworkObjects = (snapshotArtworks || [])
        .map((ea) => ea.artwork as Record<string, unknown>)
        .filter((artwork) => !artwork.hiddenFromExhibition && artwork.artworkType === 'image')

      // Fetch live rows for EVERY snapshot entry (all artwork types), not just
      // the image subset above: the enriched `exhibitionArtworks` below feeds
      // the 3D scene directly (the visit page no longer makes a second
      // /api/exhibition-artworks request), so sound/video/text artworks need
      // their live metadata here too.
      const allSnapshotArtworkIds = (snapshotArtworks || [])
        .map((ea) => {
          const art = ea.artwork as Record<string, unknown> | undefined
          return (art?.id as string) ?? (ea.artworkId as string)
        })
        .filter(Boolean)

      // The print presentations are looked up alongside the live rows rather
      // than after them: keyed by id, they are trimmed to the final list below.
      const presentationsPromise = getPrintPresentations(
        snapshotArtworkObjects.map((a) => a.id as string),
      )
      // Observed now so that, if the read below throws first, this promise
      // can't reject unhandled; awaiting it later still surfaces its error.
      presentationsPromise.catch(() => {})
      const liveArtworks = await prisma.artwork.findMany({
        where: { id: { in: allSnapshotArtworkIds } },
        select: {
          id: true,
          slug: true,
          name: true,
          artworkType: true,
          title: true,
          author: true,
          year: true,
          technique: true,
          dimensions: true,
          description: true,
          imageUrl: true,
          textContent: true,
          textContentSecond: true,
          soundUrl: true,
          videoUrl: true,
          originalWidth: true,
          originalHeight: true,
          featured: true,
          hiddenFromExhibition: true,
        },
      })
      const liveById = Object.fromEntries(liveArtworks.map((a) => [a.id, a]))

      // Snapshot layout + live artwork metadata — the exact merge
      // /api/exhibition-artworks performs, relocated here so a public visit
      // is a single round trip. Positions/display props stay frozen in the
      // snapshot; only artwork metadata (title, image, media URLs…) is live.
      const enrichedExhibitionArtworks = (snapshotArtworks || []).map((ea) => {
        const art = ea.artwork as Record<string, unknown> | undefined
        const artworkId = (art?.id as string) ?? (ea.artworkId as string)
        const live = liveById[artworkId]
        if (!live) return ea
        return {
          ...ea,
          artwork: {
            ...art,
            slug: live.slug,
            name: live.name,
            artworkType: live.artworkType,
            title: live.title,
            author: live.author,
            year: live.year,
            technique: live.technique,
            dimensions: live.dimensions,
            description: live.description,
            imageUrl: live.imageUrl,
            textContent: live.textContent,
            textContentSecond: live.textContentSecond,
            soundUrl: live.soundUrl,
            videoUrl: live.videoUrl,
            originalWidth: live.originalWidth,
            originalHeight: live.originalHeight,
            featured: live.featured,
          },
        }
      })

      const artworks = snapshotArtworkObjects
        .map((artwork) => {
          const live = liveById[artwork.id as string]
          if (!live) return artwork
          return {
            ...artwork,
            slug: live.slug,
            name: live.name,
            title: live.title,
            author: live.author,
            year: live.year,
            technique: live.technique,
            dimensions: live.dimensions,
            description: live.description,
            imageUrl: live.imageUrl,
          }
        })
        .filter((artwork) => {
          const live = liveById[artwork.id as string]
          return !live?.hiddenFromExhibition
        })

      // Each work as a photo of the print, for the pop-ups a double tap and "View Details" open
      // (AR-174); the grids' rule, so a work without a current render shows its plain image.
      const allPresentations = await presentationsPromise
      const presentations = Object.fromEntries(
        artworks
          .map((a) => a.id as string)
          .filter((id) => id in allPresentations)
          .map((id) => [id, allPresentations[id]]),
      )

      // The frozen snapshot itself is not part of the answer: what the room
      // needs from it is copied out field by field below, and sending it as
      // well roughly doubled what every visitor's phone downloads and parses.
      const { publishedSnapshot: _snapshot, ...liveExhibition } = exhibition

      return NextResponse.json({
        ...liveExhibition,
        // Exhibition content comes from live DB (via ...exhibition spread above)
        // Only 3D scene settings come from the snapshot
        spaceId: snapshotExhibition.spaceId,
        // Lighting
        ambientLightColor: snapshotExhibition.ambientLightColor,
        ambientLightIntensity: snapshotExhibition.ambientLightIntensity,
        skylightColor: snapshotExhibition.skylightColor,
        skylightIntensity: snapshotExhibition.skylightIntensity,
        ceilingLampColor: snapshotExhibition.ceilingLampColor,
        ceilingLampIntensity: snapshotExhibition.ceilingLampIntensity,
        trackLampColor: snapshotExhibition.trackLampColor,
        trackLampIntensity: snapshotExhibition.trackLampIntensity,
        trackLampsVisible: snapshotExhibition.trackLampsVisible,
        recessedLampColor: snapshotExhibition.recessedLampColor,
        recessedLampIntensity: snapshotExhibition.recessedLampIntensity,
        trackLampMaterialColor: snapshotExhibition.trackLampMaterialColor,
        trackLampAngle: snapshotExhibition.trackLampAngle,
        trackLampDistance: snapshotExhibition.trackLampDistance,
        trackLampSettings: snapshotExhibition.trackLampSettings,
        panelSettings: snapshotExhibition.panelSettings,
        benchSettings: snapshotExhibition.benchSettings,
        // The floor as published (docs/objects O6), its Objects' models read live.
        floorLayout: snapshotExhibition.floorLayout ?? null,
        floorArtworks: await loadFloorArtworks(snapshotExhibition.floorLayout, exhibition.userId),
        windowLightColor: snapshotExhibition.windowLightColor,
        windowLightIntensity: snapshotExhibition.windowLightIntensity,
        windowTransparency: snapshotExhibition.windowTransparency,
        daylightLevel: snapshotExhibition.daylightLevel,
        fillLightLevel: snapshotExhibition.fillLightLevel,
        hdriRotation: snapshotExhibition.hdriRotation,
        // Floor
        floorReflectiveness: snapshotExhibition.floorReflectiveness,
        floorMaterial: snapshotExhibition.floorMaterial,
        floorTextureScale: snapshotExhibition.floorTextureScale,
        floorTextureOffsetX: snapshotExhibition.floorTextureOffsetX,
        floorTextureOffsetY: snapshotExhibition.floorTextureOffsetY,
        floorTemperature: snapshotExhibition.floorTemperature,
        floorNormalScale: snapshotExhibition.floorNormalScale,
        floorRotation: snapshotExhibition.floorRotation,
        // Environment & Camera
        hdriEnvironment: snapshotExhibition.hdriEnvironment,
        ceilingLightMode: snapshotExhibition.ceilingLightMode,
        cameraFOV: snapshotExhibition.cameraFOV,
        cameraElevation: snapshotExhibition.cameraElevation,

        // Wall & Ceiling
        wallColor: snapshotExhibition.wallColor,
        ceilingColor: snapshotExhibition.ceilingColor,
        wallBrightness: snapshotExhibition.wallBrightness,
        // Windows
        windowFrameColor: snapshotExhibition.windowFrameColor,
        radiatorColor: snapshotExhibition.radiatorColor,
        // Autofocus groups
        autofocusGroups: snapshotExhibition.autofocusGroups,
        // Baked light: the PUBLISHED bake, from the snapshot — never the live
        // column, which holds the unreviewed draft (the `...exhibition` spread
        // above carries it, so it must be overridden here).
        bake: snapshotExhibition.bake ?? null,
        // The published sound, never the draft's (docs/background-sound), as the bake above.
        exhibitionSound: roomSoundOf(snapshotExhibition.exhibitionSound),
        // Snapshot positions enriched with live artwork metadata — consumed
        // directly by the 3D scene (no second request).
        exhibitionArtworks: enrichedExhibitionArtworks,
        artworks,
        presentations,
      })
    }

    // Legacy published exhibition (no snapshot) → return live data
    const placedExhibitionArtworks = toPlacedRows(exhibition.exhibitionArtworks)
    const artworks = placedExhibitionArtworks
      .map((ea) => ea.artwork)
      .filter((artwork) => !artwork.hiddenFromExhibition && artwork.artworkType === 'image')
    const presentations = await getPrintPresentations(artworks.map((a) => a.id))
    const { publishedSnapshot: _snapshot, ...liveExhibition } = exhibition

    return NextResponse.json({
      ...liveExhibition,
      floorArtworks: await loadFloorArtworks(exhibition.floorLayout, exhibition.userId),
      // No snapshot, no published bake; the live column is a draft.
      bake: null,
      exhibitionSound: roomSoundOf(exhibition.exhibitionSound),
      // Override the raw (already placed-only, per the query's `where`)
      // relation with its narrowed type — same reasoning as the snapshot
      // branch above: this feeds the 3D scene directly.
      exhibitionArtworks: placedExhibitionArtworks,
      artworks,
      presentations,
    })
  } catch (error) {
    // The error itself, not JSON.stringify(error) — that prints `{}` for any Error.
    console.error('[GET /api/exhibitions/by-url/[url]] error:', error)
    captureError(error, {
      flow: 'content',
      stage: 'exhibition-by-url',
      fingerprint: ['content:exhibition-by-url'],
    })
    return NextResponse.json({ error: 'Failed to fetch exhibition' }, { status: 500 })
  }
}

type PublicExhibitionRow = NonNullable<Awaited<ReturnType<typeof getExhibition>>>

/**
 * The bake preview answer: the live draft in the legacy branch's shape, plus whether the
 * draft bake matches the draft room. Judged from the very rows returned, so what is checked
 * is what is shown. The bake rides along only when current — a stale one would light a room
 * it wasn't made for. Revalidated on every use, never served from a shared cache: next.config.mjs sends
 * `Cache-Control: no-cache` for all of /api/exhibitions/:path* (the query string is not part
 * of that match, so it covers `?preview=`).
 */
async function getBakePreviewResponse(exhibition: PublicExhibitionRow) {
  const { publishedSnapshot: _publishedSnapshot, ...live } = exhibition
  const placedExhibitionArtworks = toPlacedRows(exhibition.exhibitionArtworks)
  const artworks = placedExhibitionArtworks
    .map((ea) => ea.artwork)
    .filter((artwork) => !artwork.hiddenFromExhibition && artwork.artworkType === 'image')
  const presentations = await getPrintPresentations(artworks.map((a) => a.id))

  const draft = exhibition.bake
  const bakeStatus = !isBakeRecord(draft)
    ? 'missing'
    : draft.fingerprint === fingerprintRoom(exhibition, exhibition.exhibitionArtworks)
      ? 'current'
      : 'stale'

  return NextResponse.json({
    ...live,
    floorArtworks: await loadFloorArtworks(exhibition.floorLayout, exhibition.userId),
    bake: bakeStatus === 'current' ? draft : null,
    bakeStatus,
    exhibitionSound: roomSoundOf(exhibition.exhibitionSound),
    exhibitionArtworks: placedExhibitionArtworks,
    artworks,
    presentations,
  })
}

// Edit mode: always fresh, never cached
async function getEditModeResponse(url: string) {
  const exhibition = await prisma.exhibition.findUnique({
    where: { url },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          lastName: true,
          handler: true,
          biography: true,
        },
      },
      exhibitionArtworks: {
        // Placed rows only. This is the wall editor's own exhibition load
        // (mode=edit) — an unplaced work has no wall to draw it on here.
        where: { wallId: { not: null } },
        include: {
          artwork: {
            select: {
              id: true,
              slug: true,
              name: true,
              title: true,
              author: true,
              year: true,
              technique: true,
              dimensions: true,
              imageUrl: true,
              artworkType: true,
              hiddenFromExhibition: true,
            },
          },
        },
      },
    },
  })

  if (!exhibition) {
    return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
  }

  // Check permissions for edit mode
  const session = await auth()
  const actor = actorFromSession(session)
  if (!seesOwnerView(actor, exhibition.userId)) {
    return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
  }

  const placedExhibitionArtworks = toPlacedRows(exhibition.exhibitionArtworks)
  const artworks = placedExhibitionArtworks
    .map((ea) => ea.artwork)
    .filter((artwork) => !artwork.hiddenFromExhibition)

  return NextResponse.json({
    // Never the preview token for a gallerist, whoever she views as (decision 3).
    ...withoutPreviewToken(actor, exhibition),
    floorArtworks: await loadFloorArtworks(exhibition.floorLayout, exhibition.userId),
    // `bake` is the draft here. The room's current light fingerprint (for the
    // stale check), for everyone this edit view is served to: they all bake
    // (owner, 2026-12-04). Judged from the very rows returned (the full
    // exhibition row and every placed row, with its artwork's type and
    // visibility), so a save between two reads can never label this room with
    // another room's fingerprint.
    bakeFingerprint: fingerprintRoom(exhibition, exhibition.exhibitionArtworks),
    // Why this viewer can't bake now (marked ready), or null: the bake routes refuse it too.
    bakeClosed: actor ? bakeClosedReason(exhibition, actor.role) : null,
    exhibitionArtworks: placedExhibitionArtworks,
    artworks,
  })
}
