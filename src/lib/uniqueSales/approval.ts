import { createHash } from 'node:crypto'

import { getArtworkMedia } from '@/lib/artwork/artworkMedia'
import { objectDimensionsText } from '@/lib/artwork/objectArtwork'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { EMAIL_BRAND } from '@/lib/emails/brand'
import { sendOriginalApprovedEmail, sendOriginalSentBackEmail } from '@/lib/emails/originalReview'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canApproveOriginals } from '@/lib/gallerists/permissions'
import { STAGE_NOTE_MAX } from '@/lib/gallerists/stages'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import { sanitizeMultiline } from '@/utils/sanitizeLine'

import type { PieceReview, PieceToApprove, Told } from './approvalView'
import { coverFrom } from './insurer'
import { needsPackingApproval, PACKING_NOT_APPROVED } from './packing'
import { packingFingerprint } from './packingStore'
import { careLines, CONDITIONS, PACKING_TYPES, readAnswers, splitCondition } from './piece'
import { pieceSteps, readStoredPiece, readUniquePiece } from './pieceStore'

/**
 * The Art Room's answer about an original (docs/unique-sales UQ5): what is waiting, one piece to
 * read, and the decision. Server only. Pages and routes ask `original.control` first (any admin
 * reads); deciding is the super admin's and is asked here too.
 */

const WAITING = { uniqueEnabled: true, uniqueReview: 'submitted' } as const
const fullName = (user: { name: string; lastName: string }) =>
  `${user.name} ${user.lastName}`.trim()
const titleOf = (artwork: { title: string; name: string }) => artwork.title || artwork.name

export const countToApprove = () => prisma.artwork.count({ where: WAITING })

/** The longest waiting first. */
export async function listToApprove(): Promise<PieceToApprove[]> {
  const rows = await prisma.artwork.findMany({
    where: WAITING,
    orderBy: [{ uniqueSubmittedAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      name: true,
      imageUrl: true,
      priceCents: true,
      uniqueSubmittedAt: true,
      user: {
        select: {
          name: true,
          lastName: true,
          managedBy: { select: { name: true, lastName: true } },
        },
      },
    },
  })
  return rows.map((row) => ({
    id: row.id,
    title: titleOf(row),
    imageUrl: row.imageUrl,
    artist: fullName(row.user),
    gallerist: row.user.managedBy && fullName(row.user.managedBy),
    priceCents: row.priceCents,
    submittedAt: row.uniqueSubmittedAt?.toISOString() ?? null,
  }))
}

// ── One piece ─────────────────────────────────────────────────────────────

/** Any piece whose section is on, waiting or not; null otherwise. */
export async function readPieceReview(actor: Actor, id: string): Promise<PieceReview | null> {
  const artwork = await prisma.artwork.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      title: true,
      name: true,
      artworkType: true,
      imageUrl: true,
      technique: true,
      heightCm: true,
      widthCm: true,
      depthCm: true,
      weightKg: true,
      packingType: true,
      packingPlan: true,
      packingPhotoKeys: true,
      packingApprovalFileName: true,
      uniqueApprovedAt: true,
      user: {
        select: {
          name: true,
          lastName: true,
          managedBy: { select: { name: true, lastName: true } },
        },
      },
    },
  })
  if (!artwork) return null
  // The section as this person receives it in the editor: the address only for the super admin.
  const view = await readUniquePiece(actor, artwork)
  if (!view?.enabled) return null

  const [steps, media, submitted, sentBack] = await Promise.all([
    readStoredPiece(id).then((piece) => pieceSteps(artwork, piece)),
    getArtworkMedia(id),
    lastEvent(id, 'original.submit'),
    lastEvent(id, 'original.send-back'),
  ])
  const { answers, condition } = splitCondition(readAnswers(view.displayCare))
  const place = view.shipFromAddress ?? view.pickupPlace
  const note = (sentBack?.details as { note?: unknown } | null)?.note
  const packingNeeded = needsPackingApproval({
    artworkType: artwork.artworkType,
    packingType: view.packingType,
    chosen: answers.chosen,
  })

  const shown = {
    title: titleOf(artwork),
    artworkType: artwork.artworkType,
    imageUrl: artwork.imageUrl,
    priceCents: view.priceCents,
    commissionPct: view.commissionPct,
    commissionSource: view.commissionSource,
    materials: artwork.technique,
    size: objectDimensionsText(artwork),
    weightKg: artwork.weightKg,
    packing: PACKING_TYPES.find(({ id: type }) => type === view.packingType)?.label ?? null,
    care: careLines({ artworkType: artwork.artworkType, packingType: view.packingType, answers }),
    condition: CONDITIONS.find(({ id: one }) => one === condition)?.label ?? null,
    conditionNote: view.conditionNote,
    media,
    packingCheck:
      packingNeeded || view.packing.approvedAt
        ? {
            needed: packingNeeded,
            ...view.packing,
            approvalName: artwork.packingApprovalFileName,
          }
        : null,
    shipsFromOther: view.shipsFromOther,
    uninsured: view.uninsured,
    // Where from, not the street: what there is to judge is the country.
    ...(view.addressForm && {
      shipsFrom: place ? `${place.city}, ${getCountryName(place.country)}` : null,
      cover: place && coverFrom(place.country),
    }),
  }

  return {
    id,
    ...shown,
    artist: fullName(artwork.user),
    gallerist: artwork.user.managedBy && fullName(artwork.user.managedBy),
    review: view.review,
    status: view.status,
    submittedAt: view.submittedAt,
    submittedBy: submitted?.actorName ?? null,
    approvedAt: artwork.uniqueApprovedAt?.toISOString() ?? null,
    lastNote:
      sentBack && typeof note === 'string'
        ? { note, at: sentBack.createdAt.toISOString(), byName: sentBack.actorName }
        : null,
    buyNowCapCents: view.buyNowCapCents,
    steps,
    canDecide: canApproveOriginals(actor),
    seen: createHash('sha256').update(JSON.stringify(shown)).digest('hex'),
    packingSeen: packingFingerprint(artwork),
  }
}

const lastEvent = (artworkId: string, action: 'original.submit' | 'original.send-back') =>
  prisma.auditEvent.findFirst({
    where: { recordType: 'artwork', recordId: artworkId, action },
    orderBy: { createdAt: 'desc' },
    select: { actorName: true, createdAt: true, details: true },
  })

// ── The decision ──────────────────────────────────────────────────────────

export type Decision =
  | { decision: 'approve'; seen: string }
  | { decision: 'send-back'; note: string }
export type DecisionResult =
  | { ok: true; told: Told[] }
  | { ok: false; status: 400 | 404 | 409; error: string }

const refuse = (status: 400 | 404 | 409, error: string) => ({ ok: false as const, status, error })
const MOVED_ON = 'This piece isn’t waiting for approval any more. Reload the page.'

/** After `canApproveOriginals`. Writes to the artist and their gallerist once it is stored. */
export async function decideOriginal(
  actor: Actor,
  id: string,
  decision: Decision,
): Promise<DecisionResult> {
  const before = await prisma.artwork.findUnique({ where: { id }, select: { editVersion: true } })
  const piece = before && (await readPieceReview(actor, id))
  if (!before || !piece) return refuse(404, 'This piece isn’t for sale as an original.')
  if (piece.review !== 'submitted') return refuse(409, MOVED_ON)

  return decision.decision === 'approve'
    ? approve(actor, piece, decision.seen, before.editVersion)
    : sendBack(actor, piece, decision.note)
}

async function approve(
  actor: Actor,
  piece: PieceReview,
  seen: string,
  editVersion: number,
): Promise<DecisionResult> {
  // The artist can edit it while it waits: only what was read is approved.
  if (seen !== piece.seen) {
    return refuse(409, 'This piece changed since you opened it. Reload the page and read it again.')
  }
  const missing = piece.steps.filter(({ done }) => !done)
  if (missing.length > 0 || piece.priceCents === null) {
    return refuse(
      409,
      `It can’t be approved yet. Still to do: ${missing.map(({ label }) => label).join('; ')}.`,
    )
  }
  if (piece.packingCheck?.needed && !piece.packingCheck.approvedAt) {
    return refuse(409, PACKING_NOT_APPROVED)
  }
  if (piece.commissionPct === null) {
    return refuse(409, 'Set the commission on originals first, in Sales › Pricing.')
  }

  const { count } = await prisma.artwork.updateMany({
    where: { id: piece.id, ...WAITING, editVersion },
    data: {
      uniqueReview: 'approved',
      uniqueApprovedAt: new Date(),
      uniqueApprovedById: actor.person.id,
      uniqueReviewNote: null,
      // An editor opened before this can't save over it (docs/gallerists G3).
      editVersion: { increment: 1 },
    },
  })
  if (count === 0) return refuse(409, MOVED_ON)

  await recordAudit(actor, {
    action: 'original.approve',
    record: { type: 'artwork', id: piece.id, label: piece.title },
    details: { price: formatDisplayPrice(piece.priceCents) },
  })
  const { priceCents, commissionPct } = piece
  return {
    ok: true,
    told: await tell(piece, (to, args) =>
      sendOriginalApprovedEmail(to, { ...args, priceCents, commissionPct }),
    ),
  }
}

async function sendBack(
  actor: Actor,
  piece: PieceReview,
  rawNote: string,
): Promise<DecisionResult> {
  const note = sanitizeMultiline(rawNote).trim()
  if (!note) return refuse(400, 'Write a note so they know what to change.')
  if (note.length > STAGE_NOTE_MAX) {
    return refuse(400, `Keep it under ${STAGE_NOTE_MAX.toLocaleString('en')} characters.`)
  }
  const { count } = await prisma.artwork.updateMany({
    where: { id: piece.id, ...WAITING },
    data: { uniqueReview: 'changes_requested', uniqueReviewNote: note },
  })
  if (count === 0) return refuse(409, MOVED_ON)

  await recordAudit(actor, {
    action: 'original.send-back',
    record: { type: 'artwork', id: piece.id, label: piece.title },
    details: { note },
  })
  return {
    ok: true,
    told: await tell(piece, (to, args) => sendOriginalSentBackEmail(to, { ...args, note })),
  }
}

// ── Who is told ───────────────────────────────────────────────────────────

type MailArgs = Omit<Parameters<typeof sendOriginalSentBackEmail>[1], 'note'>

/** The artist, and their gallerist while she has access. A failed email never undoes the decision. */
async function tell(
  piece: PieceReview,
  send: (to: string, args: MailArgs) => Promise<{ ok: boolean }>,
): Promise<Told[]> {
  const person = { name: true, lastName: true, email: true } as const
  const row = await prisma.artwork.findUnique({
    where: { id: piece.id },
    select: {
      user: { select: { ...person, managedBy: { select: { ...person, galleristStatus: true } } } },
    },
  })
  if (!row) return []
  const { managedBy, ...artist } = row.user
  const readers = [
    {
      person: artist,
      reader: 'artist' as const,
      artworkUrl: `${EMAIL_BRAND.siteUrl}/dashboard/artworks/${piece.id}/edit`,
    },
    ...(managedBy?.galleristStatus === 'active'
      ? [
          {
            person: managedBy,
            reader: 'gallerist' as const,
            artworkUrl: `${EMAIL_BRAND.siteUrl}/gallerist/artists`,
          },
        ]
      : []),
  ]
  return Promise.all(
    readers.map(async ({ person: to, reader, artworkUrl }) => {
      const sent = to.email
        ? await send(to.email, {
            to: { name: to.name, reader },
            artistName: fullName(artist),
            title: piece.title,
            artworkUrl,
          }).catch(() => ({ ok: false }))
        : { ok: false }
      if (to.email && !sent.ok) {
        captureError(new Error('original review email not sent'), {
          flow: 'email',
          stage: 'original-review',
          level: 'warning',
        })
      }
      return { name: fullName(to), sent: sent.ok }
    }),
  )
}
