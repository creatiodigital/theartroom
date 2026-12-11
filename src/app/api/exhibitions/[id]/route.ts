import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'
import { deleteFromR2 } from '@/lib/r2'

import { Prisma } from '@/generated/prisma'
import { auth } from '@/auth'
import { requireOwnership } from '@/lib/authUtils'
import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { deleteBakeObjects } from '@/lib/bake/bakeStorage'
import { BAKE_GATE_MESSAGES } from '@/lib/bake/publishGate'
import { clampTrackThrow } from '@/lib/bake/trackThrow'
import { FILL_MAX } from '@/lib/bake/dimmer'
import { closeFeaturedGaps } from '@/lib/exhibitions/featured'
import {
  SOUND_CREDIT_NEEDED,
  exhibitionSoundOf,
  soundSettingsOf,
  soundTextTooLong,
} from '@/lib/exhibitionSound'
import { deleteUnusedSound, publishedSoundUrl } from '@/lib/exhibitionSound/cleanup.server'
import { exhibitionUpdateRoles } from '@/lib/exhibitionUpdateRoles'
import {
  actorFromSession,
  forbidden,
  getActor,
  requirePermission,
  seesOwnerView,
  withoutPreviewToken,
} from '@/lib/gallerists/actor'
import { EDIT_COALESCE_MINUTES, changedFields, recordAudit } from '@/lib/gallerists/audit'
import {
  exhibitionWriteError,
  isRecordNotFound,
  staleError,
  takeEditVersion,
} from '@/lib/gallerists/editLocks'
import { can } from '@/lib/gallerists/permissions'
import { recordPublishEvent } from '@/lib/gallerists/stageEvents'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { freezeExhibition } from '@/lib/exhibitionSnapshot'
import { floorArtworkIds, parseFloorLayout } from '@/lib/floor/floorLayout'
import { secondLanguageOf } from '@/lib/roomLanguage'

import { sanitizeLine } from '@/utils/sanitizeLine'
import { slugify } from '@/utils/slugify'
import { recordSlugChange } from '@/lib/seo/slugRedirects'
import type { PanelSettings } from '@/components/scene/spaces/objects/Panel/panelSettings'
import type { BenchSettings } from '@/components/scene/spaces/objects/Bench/benchSettings'

type ExhibitionUpdateBody = {
  mainTitle?: string
  url?: string
  description?: string
  shortDescription?: string
  status?: string // 'current' | 'past'
  published?: boolean
  // Gates the 3D room alone (the "Enter 3D Room" button + the
  // scene API) — independent of `published`, which gates the page.
  spacePublished?: boolean
  previewEnabled?: boolean
  hasPendingChanges?: boolean
  thumbnailUrl?: string
  bannerUrl?: string
  startDate?: string
  endDate?: string
  // Lighting customization
  ambientLightColor?: string
  ambientLightIntensity?: number
  skylightColor?: string
  skylightIntensity?: number
  ceilingLampColor?: string
  ceilingLampIntensity?: number
  trackLampColor?: string
  trackLampIntensity?: number
  trackLampsVisible?: boolean
  recessedLampColor?: string
  recessedLampIntensity?: number
  recessedLampAngle?: number
  recessedLampDistance?: number
  trackLampMaterialColor?: string
  trackLampAngle?: number
  trackLampDistance?: number
  trackLampSettings?: Record<string, { rotation: number; enabled: boolean; offset?: number }> | null
  panelSettings?: Record<string, PanelSettings> | null
  benchSettings?: Record<string, BenchSettings> | null
  /** The floor (docs/objects O6); validated by `parseFloorLayout`. */
  floorLayout?: unknown
  windowLightColor?: string
  windowLightIntensity?: number
  windowTransparency?: boolean
  daylightLevel?: number
  fillLightLevel?: number
  hdriRotation?: number
  floorReflectiveness?: number
  floorMaterial?: string
  floorTextureScale?: number
  floorTextureOffsetX?: number
  floorTextureOffsetY?: number
  floorTemperature?: number
  floorNormalScale?: number
  floorRotation?: number
  // Camera settings
  cameraFOV?: number
  cameraElevation?: number
  hdriEnvironment?: string
  ceilingLightMode?: string

  // Wall & Ceiling
  wallColor?: string
  ceilingColor?: string
  wallBrightness?: number

  // Windows
  windowFrameColor?: string
  radiatorColor?: string

  // Autofocus groups
  autofocusGroups?: Array<{ id: string; name: string; artworkIds: string[] }> | null

  // Shadow decal controls
  shadowBlur?: number
  shadowSpread?: number
  shadowOpacity?: number
  shadowDirection?: number

  // AR-182: the 3D room's second language (a code from SECOND_LANGUAGES, or null) and its
  // visitor switch. Read live by the room, so they take effect at once, without a publish.
  secondLanguage?: string | null
  secondLanguageVisible?: boolean

  /** The sound's settings (docs/background-sound BS2); its file has its own route. */
  exhibitionSound?: unknown
}

/** AR-182: keys the room reads live (never from the snapshot): changing them is not a pending change. */
const LIVE_KEYS = new Set(['secondLanguage', 'secondLanguageVisible'])

/* ------------------------ GET ------------------------ */
export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    const exhibition = await prisma.exhibition.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            lastName: true,
            handler: true,
          },
        },
      },
    })

    if (!exhibition) {
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
    }

    // Draft (unpublished) exhibitions are visible only to their owner or an
    // admin. And the secret `previewToken` (which unlocks the preview page)
    // must never be returned to anyone else — the public visit path is
    // /api/exhibitions/by-url, which applies the same gate. Neither is the
    // draft `bake` (AR-161): an unreviewed bake no visitor may get; the one
    // visitors get travels in `publishedSnapshot`. Nor the draft's sound.
    const actor = actorFromSession(await auth())
    const isOwnerOrAdmin = seesOwnerView(actor, exhibition.userId)

    if (!exhibition.published && !isOwnerOrAdmin) {
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
    }

    if (!isOwnerOrAdmin) {
      const {
        previewToken: _previewToken,
        bake: _bake,
        exhibitionSound: _exhibitionSound,
        ...safe
      } = exhibition
      return NextResponse.json(safe)
    }

    // Never the preview token for a gallerist, whoever she views as (decision 3).
    return NextResponse.json(withoutPreviewToken(actor, exhibition))
  } catch (error) {
    console.error('[GET /api/exhibitions/[id]] error:', error)
    return NextResponse.json({ error: 'Failed to fetch exhibition' }, { status: 500 })
  }
}

const bakeIdOf = (bake: unknown): string | null => {
  const id = (bake as { id?: unknown } | null)?.id
  return typeof id === 'string' ? id : null
}

const publishedBakeIdOf = (snapshot: unknown): string | null =>
  bakeIdOf((snapshot as { exhibition?: { bake?: unknown } } | null)?.exhibition?.bake)

/**
 * After a publish replaced the snapshot: the bake visitors had before goes, unless the row,
 * re-read now, still publishes it or holds it as the draft (a concurrent bake save or
 * publish may have moved either pointer). A failed cleanup never fails the publish.
 */
async function deleteReplacedBake(exhibitionId: string, previousBakeId: string) {
  try {
    const now = await prisma.exhibition.findUnique({
      where: { id: exhibitionId },
      select: { bake: true, publishedSnapshot: true },
    })
    if (
      previousBakeId === bakeIdOf(now?.bake) ||
      previousBakeId === publishedBakeIdOf(now?.publishedSnapshot)
    ) {
      return
    }
    await deleteBakeObjects(exhibitionId, previousBakeId)
  } catch (err) {
    console.error('[PUT /api/exhibitions/[id]] bake cleanup failed:', err)
    captureError(err, {
      flow: 'admin',
      stage: 'publish-bake-cleanup',
      level: 'warning',
      extra: { exhibitionId, bakeId: previousBakeId },
    })
  }
}

/**
 * The audit events of one PUT (docs/gallerists G1): each publishing step on its own, and the
 * owner's edits as one "Updated" per editing session (field names only).
 */
async function auditExhibitionUpdate(
  id: string,
  before: { mainTitle: string; published: boolean },
  body: Record<string, unknown>,
  edits: boolean,
) {
  const actor = await getActor()
  const record = { type: 'exhibition' as const, id, label: before.mainTitle }
  if (body.published === true) {
    await recordAudit(actor, {
      action: before.published ? 'exhibition.publish-changes' : 'exhibition.publish',
      record,
    })
  } else if (body.published === false) {
    await recordAudit(actor, { action: 'exhibition.unpublish', record })
  } else if (body.hasPendingChanges === false) {
    await recordAudit(actor, { action: 'exhibition.publish-changes', record })
  }
  if (typeof body.previewEnabled === 'boolean') {
    await recordAudit(actor, {
      action: 'exhibition.preview-link',
      record,
      details: { enabled: body.previewEnabled },
    })
  }
  if (typeof body.spacePublished === 'boolean') {
    await recordAudit(actor, {
      action: 'exhibition.room',
      record,
      details: { shown: body.spacePublished },
    })
  }
  if (edits) {
    const fields = changedFields(body, PUBLISH_KEYS)
    if (fields.length > 0) {
      await recordAudit(
        actor,
        { action: 'exhibition.update', record, details: { fields } },
        { coalesceMinutes: EDIT_COALESCE_MINUTES },
      )
    }
  }
}

const PUBLISH_KEYS = ['published', 'spacePublished', 'previewEnabled', 'hasPendingChanges'] as const

/* -------------- PUT (requires auth + ownership; publishing requires an admin) -------------- */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    const currentExhibition = await prisma.exhibition.findUnique({
      where: { id },
      select: {
        userId: true,
        url: true,
        mainTitle: true,
        spaceId: true,
        published: true,
        spacePublished: true,
        previewEnabled: true,
        stage: true,
        editVersion: true,
        exhibitionSound: true,
      },
    })
    if (!currentExhibition)
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })

    const body = (await request.json()) as ExhibitionUpdateBody
    // Out of the body before anything reads its keys: never a field, never a publish key.
    const expectedVersion = takeEditVersion(body as Record<string, unknown>)

    // Publishing is the gallery's call: whatever puts the show (or its preview) in front
    // of people needs an admin, any admin — never a gallerist, whoever she views as
    // (docs/gallerists, decision 3). Every other edit is the owner's (or whoever views as
    // them, or a superAdmin's).
    const roles = exhibitionUpdateRoles(body as Record<string, unknown>)
    if (roles.admin) {
      // The preview link and the publishing keys are two rows of the matrix; a body with both
      // needs both.
      const previewOnly = Object.keys(body).every((key) => key === 'previewEnabled')
      if (body.previewEnabled !== undefined) {
        const { error } = await requirePermission('exhibition.preview-link')
        if (error) return error
      }
      if (!previewOnly) {
        const { error } = await requirePermission('exhibition.publish')
        if (error) return error
      }
    }
    if (roles.owner) {
      const { error } = await requireOwnership(currentExhibition.userId)
      if (error) return error
      // docs/gallerists G2: the owner's edits wait while the exhibition is with the admin; G3:
      // and while someone else is editing it.
      const locked = await exhibitionWriteError(await getActor(), {
        id,
        stage: currentExhibition.stage,
      })
      if (locked) return locked
      // G3's safety net: a form save that carried the version it loaded is refused when someone
      // saved since (the 3D tools and background writes don't take part).
      if (expectedVersion !== null && expectedVersion !== currentExhibition.editVersion) {
        return staleError()
      }
    }

    // Sanitize single-line text fields. `description` is rich-text
    // HTML — DOMPurify cleans at render. shortDescription is plain
    // text but multi-paragraph optional, so we still treat as a single
    // line for now (no newlines today; revisit if product asks).
    if (body.mainTitle !== undefined) body.mainTitle = sanitizeLine(String(body.mainTitle))
    if (body.url !== undefined) body.url = sanitizeLine(String(body.url))
    if (body.shortDescription !== undefined) {
      body.shortDescription = sanitizeLine(String(body.shortDescription))
    }
    if (
      (typeof body.mainTitle === 'string' && body.mainTitle.length > 200) ||
      (typeof body.url === 'string' && body.url.length > 200) ||
      (typeof body.shortDescription === 'string' && body.shortDescription.length > 500)
    ) {
      return NextResponse.json({ error: 'One or more fields are too long.' }, { status: 400 })
    }
    if (
      (body.secondLanguage !== undefined &&
        body.secondLanguage !== null &&
        !secondLanguageOf(body.secondLanguage)) ||
      (body.secondLanguageVisible !== undefined && typeof body.secondLanguageVisible !== 'boolean')
    ) {
      return NextResponse.json({ error: 'Unknown language setting.' }, { status: 400 })
    }

    const data: Prisma.ExhibitionUpdateInput = {}
    if (body.mainTitle !== undefined) {
      data.mainTitle = body.mainTitle
      // Use custom URL if provided, otherwise auto-generate from title
      const newUrl = body.url ? slugify(body.url) : slugify(body.mainTitle)
      data.url = newUrl

      // Check if another exhibition already uses this URL. `url` is unique
      // across all artists, not per artist.
      const conflict = await prisma.exhibition.findFirst({
        where: {
          url: newUrl,
          id: { not: id },
        },
        select: { id: true },
      })
      if (conflict) {
        return NextResponse.json(
          { error: 'An exhibition with this name already exists' },
          { status: 409 },
        )
      }
    }
    if (body.description !== undefined) data.description = body.description
    if (body.shortDescription !== undefined) data.shortDescription = body.shortDescription
    if (body.status !== undefined) data.status = body.status
    // Off the site, or closed: no longer featured (docs/exhibition-order EO1).
    const leavesFeatured = body.published === false || body.status === 'past'
    if (leavesFeatured) data.featuredOrder = null
    if (body.thumbnailUrl !== undefined) data.thumbnailUrl = body.thumbnailUrl
    if (body.bannerUrl !== undefined) data.bannerUrl = body.bannerUrl
    if (body.startDate !== undefined) data.startDate = new Date(body.startDate)
    if (body.endDate !== undefined) data.endDate = new Date(body.endDate)
    // Lighting customization
    if (body.ambientLightColor !== undefined) data.ambientLightColor = body.ambientLightColor
    if (body.ambientLightIntensity !== undefined)
      data.ambientLightIntensity = body.ambientLightIntensity
    if (body.skylightColor !== undefined) data.skylightColor = body.skylightColor
    if (body.skylightIntensity !== undefined) data.skylightIntensity = body.skylightIntensity
    if (body.ceilingLampColor !== undefined) data.ceilingLampColor = body.ceilingLampColor
    if (body.ceilingLampIntensity !== undefined)
      data.ceilingLampIntensity = body.ceilingLampIntensity
    if (body.trackLampColor !== undefined) data.trackLampColor = body.trackLampColor
    if (body.trackLampIntensity !== undefined) data.trackLampIntensity = body.trackLampIntensity
    if (body.trackLampsVisible !== undefined) data.trackLampsVisible = body.trackLampsVisible
    if (body.recessedLampColor !== undefined) data.recessedLampColor = body.recessedLampColor
    if (body.recessedLampIntensity !== undefined)
      data.recessedLampIntensity = body.recessedLampIntensity
    if (body.recessedLampAngle !== undefined)
      data.recessedLampAngle = Math.max(0.1, Math.min(1.2, body.recessedLampAngle))
    if (body.recessedLampDistance !== undefined)
      data.recessedLampDistance = Math.max(1, Math.min(20, body.recessedLampDistance))
    if (body.trackLampMaterialColor !== undefined)
      data.trackLampMaterialColor = body.trackLampMaterialColor
    if (body.trackLampAngle !== undefined)
      data.trackLampAngle = Math.max(0.1, Math.min(1.2, body.trackLampAngle))
    // 1–10 m, or 0: no cut-off.
    if (body.trackLampDistance !== undefined)
      data.trackLampDistance = clampTrackThrow(body.trackLampDistance)
    if (body.trackLampSettings !== undefined)
      data.trackLampSettings =
        body.trackLampSettings === null ? Prisma.JsonNull : body.trackLampSettings
    if (body.panelSettings !== undefined)
      data.panelSettings = body.panelSettings === null ? Prisma.JsonNull : body.panelSettings
    if (body.benchSettings !== undefined)
      data.benchSettings = body.benchSettings === null ? Prisma.JsonNull : body.benchSettings
    if (body.floorLayout !== undefined) {
      // Only the owner's own Objects stand on the floor: anything else is dropped, never trusted.
      const layout = parseFloorLayout(body.floorLayout)
      const ids = floorArtworkIds(layout)
      const own = ids.length
        ? await prisma.artwork.findMany({
            where: { id: { in: ids }, userId: currentExhibition.userId, artworkType: 'object' },
            select: { id: true },
          })
        : []
      const allowed = new Set(own.map((a) => a.id))
      const clean = parseFloorLayout({
        ...layout,
        items: layout.items.filter((i) => i.kind !== 'object' || allowed.has(i.artworkId)),
      })
      data.floorLayout =
        clean.items.length > 0 ? (clean as unknown as Prisma.InputJsonValue) : Prisma.JsonNull
    }
    if (body.windowLightColor !== undefined) data.windowLightColor = body.windowLightColor
    if (body.windowLightIntensity !== undefined)
      data.windowLightIntensity = body.windowLightIntensity
    if (body.windowTransparency !== undefined) data.windowTransparency = body.windowTransparency
    // AR-169: shares of the space's daylight and soft fill, 0–1.
    if (body.daylightLevel !== undefined)
      data.daylightLevel = Math.max(0, Math.min(1, body.daylightLevel))
    if (body.fillLightLevel !== undefined)
      data.fillLightLevel = Math.max(0, Math.min(FILL_MAX, body.fillLightLevel))
    if (body.hdriRotation !== undefined) data.hdriRotation = body.hdriRotation
    if (body.floorReflectiveness !== undefined) data.floorReflectiveness = body.floorReflectiveness
    if (body.floorMaterial !== undefined) data.floorMaterial = body.floorMaterial
    if (body.floorTextureScale !== undefined) {
      // Clamp scale between 0.5 and 5.0
      data.floorTextureScale = Math.max(0.5, Math.min(8.0, body.floorTextureScale))
    }
    if (body.floorTextureOffsetX !== undefined) data.floorTextureOffsetX = body.floorTextureOffsetX
    if (body.floorTextureOffsetY !== undefined) data.floorTextureOffsetY = body.floorTextureOffsetY
    if (body.floorTemperature !== undefined) {
      // Clamp temperature between -1 (cool) and 1 (warm)
      data.floorTemperature = Math.max(-1, Math.min(1, body.floorTemperature))
    }
    if (body.floorNormalScale !== undefined) {
      // Clamp normal scale between 0 and 5.0
      data.floorNormalScale = Math.max(0, Math.min(5.0, body.floorNormalScale))
    }
    if (body.floorRotation !== undefined) {
      // Clamp rotation between 0 and 360 degrees
      data.floorRotation = ((body.floorRotation % 360) + 360) % 360
    }
    // Camera settings
    if (body.cameraFOV !== undefined) {
      // Clamp FOV between 40 and 60
      data.cameraFOV = Math.max(40, Math.min(60, body.cameraFOV))
    }
    if (body.cameraElevation !== undefined) {
      // Clamp elevation between 1.5 and 1.7 meters
      data.cameraElevation = Math.max(1.5, Math.min(1.7, body.cameraElevation))
    }

    if (body.hdriEnvironment !== undefined) data.hdriEnvironment = body.hdriEnvironment
    if (body.ceilingLightMode !== undefined) data.ceilingLightMode = body.ceilingLightMode

    // Wall & Ceiling
    if (body.wallColor !== undefined) data.wallColor = body.wallColor
    if (body.ceilingColor !== undefined) data.ceilingColor = body.ceilingColor
    if (body.wallBrightness !== undefined)
      data.wallBrightness = Math.max(1.0, Math.min(5.0, body.wallBrightness))

    // Windows
    if (body.windowFrameColor !== undefined) data.windowFrameColor = body.windowFrameColor
    if (body.radiatorColor !== undefined) data.radiatorColor = body.radiatorColor

    // Autofocus groups
    if (body.autofocusGroups !== undefined)
      data.autofocusGroups = body.autofocusGroups === null ? Prisma.JsonNull : body.autofocusGroups

    // AR-182: the room's second language and its visitor switch
    if (body.secondLanguage !== undefined) data.secondLanguage = body.secondLanguage
    if (body.secondLanguageVisible !== undefined)
      data.secondLanguageVisible = body.secondLanguageVisible

    // The sound's settings (docs/background-sound): only its settings, whatever else is sent. The
    // file and the rights are the sound's own route's.
    if (body.exhibitionSound !== undefined) {
      const sound = exhibitionSoundOf(currentExhibition.exhibitionSound)
      const settings = soundSettingsOf(body.exhibitionSound)
      if (!sound) {
        return NextResponse.json({ error: 'This exhibition has no sound.' }, { status: 409 })
      }
      // Never without its credit (owner, 2026-12-11: no copyright issues).
      if (!settings.credit) return NextResponse.json(SOUND_CREDIT_NEEDED, { status: 400 })
      if (soundTextTooLong(settings)) {
        return NextResponse.json({ error: 'One or more fields are too long.' }, { status: 400 })
      }
      data.exhibitionSound = { ...sound, ...settings }
    }

    // Shadow decal controls
    if (body.shadowBlur !== undefined)
      data.shadowBlur = Math.max(0.01, Math.min(0.08, body.shadowBlur))
    if (body.shadowSpread !== undefined)
      data.shadowSpread = Math.max(0.5, Math.min(3.0, body.shadowSpread))
    if (body.shadowOpacity !== undefined)
      data.shadowOpacity = Math.max(0.05, Math.min(0.8, body.shadowOpacity))
    if (body.shadowDirection !== undefined)
      data.shadowDirection = Math.max(0.0, Math.min(1.0, body.shadowDirection))

    // Baked spaces (AR-161) light the room from a stored bake, so a snapshot there is only
    // ever a publish: it is frozen only when the exhibition is published after this
    // request, and the room it shows visitors must carry a current, reviewed bake (the
    // gate below). Other spaces keep today's snapshots, preview included.
    const bakedSpace = isBakedSpace(currentExhibition.spaceId)
    const publishedAfter =
      body.published === true || body.published === false
        ? body.published
        : currentExhibition.published
    const spacePublishedAfter =
      body.spacePublished !== undefined
        ? body.spacePublished === true
        : currentExhibition.spacePublished
    // One snapshot per request, however many branches below ask for it. In a baked space
    // it carries the draft bake only when that bake passes the gate (else `bake: null`).
    let frozen: Awaited<ReturnType<typeof freezeExhibition>> | undefined
    const freeze = async () => (frozen ??= await freezeExhibition(id)).snapshot

    // Preview toggle (only meaningful when unpublished)
    if (body.previewEnabled !== undefined) {
      data.previewEnabled = body.previewEnabled
      if (bakedSpace) {
        // The bake preview link is only a credential: it shows the live draft with its
        // bake, so it neither freezes nor clears the visitors' snapshot.
        data.previewToken = body.previewEnabled ? crypto.randomUUID() : null
      } else if (body.previewEnabled) {
        // Generate a unique preview token when enabling
        data.previewToken = crypto.randomUUID()
        // Build a snapshot so the preview link serves frozen data
        data.publishedSnapshot = await freeze()
        data.hasPendingChanges = false
      } else {
        // Clear token and snapshot when disabling preview
        data.previewToken = null
        data.publishedSnapshot = Prisma.JsonNull
      }
    }

    // docs/gallerists G2: a publish ends the round — the stage goes back to draft, so the live show
    // is edited (and resubmitted) like any draft. An "Update exhibition" on a live show publishes too.
    const publishes =
      body.published === true || (body.hasPendingChanges === false && currentExhibition.published)
    const endsRound = publishes && currentExhibition.stage !== 'draft'
    if (endsRound) {
      data.stage = 'draft'
      data.stageChangedAt = new Date()
    }

    // --- Draft/Publish logic ---
    if (body.published === true) {
      // Publishing or re-publishing: build snapshot from current state
      data.published = true
      data.publishedSnapshot = await freeze()
      data.publishedAt = new Date()
      data.hasPendingChanges = false
      // Retire the preview credential: once the show is open to everyone the
      // token has no job left, and leaving it live means one scraped during the
      // draft still opens the show if it is later unpublished. The UI hides the
      // rotate control while a show is published, so the owner could not close
      // that door themselves. Assigned after the previewEnabled block above so
      // publishing wins when a request carries both.
      data.previewEnabled = false
      data.previewToken = null
    } else if (body.published === false) {
      // Unpublishing: clear snapshot
      data.published = false
      data.publishedSnapshot = Prisma.JsonNull
      data.publishedAt = null
      data.hasPendingChanges = false
    } else if (body.hasPendingChanges === false) {
      // Explicit clear of pending changes (e.g. "Update Exhibition" for preview)
      data.hasPendingChanges = false
      // Rebuild snapshot so the preview link reflects the latest state. In a baked space
      // the preview reads the live draft instead, and on a live exhibition this is
      // "Update Exhibition": it republishes (gated below).
      if (bakedSpace ? currentExhibition.published : currentExhibition.previewEnabled) {
        data.publishedSnapshot = await freeze()
      }
    } else {
      // Any other edit on a published or preview-enabled exhibition → mark as having pending
      // changes. (In a baked space, issuing or revoking the preview link is not an edit.)
      const previewLinkOnly =
        bakedSpace && Object.keys(body).every((key) => key === 'previewEnabled')
      // Nor is a setting the room reads live (AR-182: the languages): it is already in effect.
      const liveOnly = Object.keys(body).every((key) => LIVE_KEYS.has(key))
      if (
        !previewLinkOnly &&
        !liveOnly &&
        (currentExhibition.published || currentExhibition.previewEnabled)
      ) {
        data.hasPendingChanges = true
      }
    }

    // --- 3D space publish logic ---
    if (body.spacePublished !== undefined) {
      data.spacePublished = body.spacePublished

      // A baked room switched on while the page is unpublished is frozen later, by the
      // publish that shows it (`published: true` always re-freezes).
      if (body.spacePublished === true && (!bakedSpace || publishedAfter)) {
        // The snapshot freezes the room at the moment it is published. An
        // exhibition whose page went live weeks before its room was finished
        // still carries that empty early snapshot, so revealing the room has
        // to re-freeze it — otherwise visitors walk into the room as it was,
        // not as it is. Switching OFF deliberately leaves the snapshot alone,
        // so a room taken down for repairs is not lost.
        data.publishedSnapshot = await freeze()
        data.hasPendingChanges = false
      }
    }

    // --- Baked room gate (AR-161) ---
    // A new snapshot that puts a baked room in front of visitors must carry a bake made
    // for the room exactly as it stands, and one the admin reviewed. The verdict comes
    // from the very read the snapshot froze, so what is checked is what ships. A refusal
    // writes nothing. A page-only publish (room switched off) goes through, its snapshot
    // without the refused bake.
    const refusal = frozen?.bakeRefusal
    if (bakedSpace && refusal && publishedAfter && spacePublishedAfter) {
      return NextResponse.json(
        { error: refusal, message: BAKE_GATE_MESSAGES[refusal] },
        { status: 409 },
      )
    }

    // The bake and the sound visitors had until now, so their files can go once the new snapshot
    // is in (or the old one is cleared).
    let previousBakeId: string | null = null
    let previousSoundUrl: string | null = null
    if (data.publishedSnapshot !== undefined) {
      const previous = await prisma.exhibition.findUnique({
        where: { id },
        select: { publishedSnapshot: true },
      })
      if (frozen) previousBakeId = publishedBakeIdOf(previous?.publishedSnapshot)
      previousSoundUrl = publishedSoundUrl(previous?.publishedSnapshot)
    }

    if (expectedVersion !== null) data.editVersion = { increment: 1 }
    let updated
    try {
      updated = await prisma.exhibition.update({
        // The version again, in the write itself: a save that raced past the check above.
        where: expectedVersion !== null ? { id, editVersion: expectedVersion } : { id },
        data,
      })
    } catch (error) {
      if (expectedVersion !== null && isRecordNotFound(error)) return staleError()
      throw error
    }

    if (leavesFeatured) await closeFeaturedGaps()

    // A new URL: the old address keeps working, sent on to the new one (AR-193).
    if (typeof data.url === 'string' && data.url !== currentExhibition.url) {
      await recordSlugChange('exhibition', currentExhibition.url, id)
    }

    if (frozen && previousBakeId) await deleteReplacedBake(id, previousBakeId)
    await deleteUnusedSound(id, previousSoundUrl)

    await auditExhibitionUpdate(id, currentExhibition, body as Record<string, unknown>, roles.owner)
    if (endsRound) await recordPublishEvent(id, await getActor())

    // Re-render the homepage, which lists current exhibitions.
    if (
      body.published !== undefined ||
      body.mainTitle !== undefined ||
      data.hasPendingChanges !== undefined
    ) {
      revalidatePath('/')
    }

    // Never the preview link's token to a gallerist (G1), also in a save's reply.
    return NextResponse.json(withoutPreviewToken(await getActor(), updated))
  } catch (error) {
    console.error('[PUT /api/exhibitions/[id]] error:', error)
    return NextResponse.json({ error: 'Failed to update exhibition' }, { status: 500 })
  }
}

/* ------------------------ DELETE (requires auth + ownership) ------------------------ */
export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    // Fetch the exhibition to verify ownership and get the featuredImageUrl
    const exhibition = await prisma.exhibition.findUnique({
      where: { id },
      select: {
        userId: true,
        featuredImageUrl: true,
        mainTitle: true,
        stage: true,
        exhibitionSound: true,
        publishedSnapshot: true,
      },
    })

    if (!exhibition) return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })

    // Verify ownership
    const { error: authError } = await requireOwnership(exhibition.userId)
    if (authError) return authError
    // Never a gallerist, not even as the artist (docs/gallerists, decision 6).
    const actor = await getActor()
    if (!actor || !can(actor.role, 'exhibition.delete')) {
      return forbidden('Only The Art Room can delete an exhibition.')
    }
    // Nor its artist while it is with the admin (G2), nor while someone else edits it (G3).
    const locked = await exhibitionWriteError(actor, { id, stage: exhibition.stage })
    if (locked) return locked
    if (exhibition?.featuredImageUrl) {
      try {
        await deleteFromR2(exhibition.featuredImageUrl)
      } catch (error) {
        console.warn('Failed to delete featured image blob:', error)
        // Continue anyway - the blob might not exist
      }
    }

    await prisma.exhibition.delete({ where: { id } })
    await closeFeaturedGaps()
    // Its sound: the draft's file, and the one visitors heard.
    const soundUrls = [
      exhibitionSoundOf(exhibition.exhibitionSound)?.url,
      publishedSoundUrl(exhibition.publishedSnapshot),
    ]
    for (const url of new Set(soundUrls)) await deleteUnusedSound(id, url)

    await recordAudit(actor, {
      action: 'exhibition.delete',
      record: { type: 'exhibition', id, label: exhibition.mainTitle },
    })

    revalidatePath('/')

    return NextResponse.json({ success: true, id })
  } catch (error) {
    console.error('[DELETE /api/exhibitions/[id]] error:', error)
    return NextResponse.json({ error: 'Failed to delete exhibition' }, { status: 500 })
  }
}
