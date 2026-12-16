import { Prisma } from '@/generated/prisma'
import { ON_SALE_MESSAGES } from '@/lib/artwork/onSale'
import { recordPriceChanges } from '@/lib/artwork/priceAudit'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import {
  can,
  canAcceptUniqueTerms,
  canSeePickupAddress,
  canSetOriginalsTerms,
  ORIGINALS_TERMS_REFUSED,
  PICKUP_ADDRESS_REFUSED,
} from '@/lib/gallerists/permissions'
import { isValidGalleryCommissionPct } from '@/lib/galleryCommission'
import prisma from '@/lib/prisma'
import { getOriginalsPricing } from '@/lib/settings'
import { sanitizeLine, sanitizeMultiline } from '@/utils/sanitizeLine'

import { coverFrom } from './insurer'
import { PACKING_LOCKED, PACKING_PLAN_LIMIT } from './packing'
import { photoIdOf } from './packingStore'
import { parsePickupAddress, PICKUP_COUNTRIES } from './parsePickupAddress'
import {
  CARE_NOTE,
  canBeUnique,
  CONDITIONS,
  INVALID_PRICE,
  isCareOption,
  isOriginalOnSale,
  isPackingType,
  isValidPriceCents,
  NOTE_LIMIT,
  priceLockReason,
  questionsFor,
  readAnswers,
  splitCondition,
  takesNote,
  uniqueSteps,
  writeAnswers,
  type PackingType,
  type PieceFacts,
  type UniqueReview,
} from './piece'
import type { PickupAddress } from './pickupAddress'
import { hasPickupAddress, readPickupAddress } from './pickupAddressStore'
import type { UniquePieceView } from './pieceView'
import { CLOSED_STATUSES } from './sale'

/**
 * "Sell as unique piece" on the server (docs/unique-sales UQ4): what the editor receives, what a
 * save may change, and Send for approval. THE one place the section's private fields are read and
 * written, and each rule of who asks is here.
 */

const STORED = {
  uniqueEnabled: true,
  uniqueReview: true,
  uniqueReviewNote: true,
  uniqueSubmittedAt: true,
  priceCents: true,
  commissionPctOverride: true,
  commissionOverrideNote: true,
  buyNowShown: true,
  originalStatus: true,
  packingType: true,
  displayCare: true,
  conditionNote: true,
  packingPlan: true,
  packingPhotoKeys: true,
  packingApprovedAt: true,
  // The sale that holds it: one at a time (docs/unique-sales UQ9).
  uniqueSales: {
    where: { status: { notIn: [...CLOSED_STATUSES] } },
    select: { id: true, ref: true },
    take: 1,
  },
} satisfies Prisma.ArtworkSelect

export type StoredPiece = Prisma.ArtworkGetPayload<{ select: typeof STORED }>

export const readStoredPiece = (id: string): Promise<StoredPiece> =>
  prisma.artwork.findUniqueOrThrow({ where: { id }, select: STORED })

// ── The terms ─────────────────────────────────────────────────────────────

/** The wording accepted, kept with the acceptance. Change it when the terms' text changes. */
const TERMS_VERSION = '2026-12-13'

/** When the artist accepted the unique-piece terms, once for all their pieces: from the audit log. */
export async function uniqueTermsAcceptedAt(artistId: string): Promise<Date | null> {
  const accepted = await prisma.auditEvent.findFirst({
    where: { recordType: 'artist', recordId: artistId, action: 'artist.unique-terms' },
    select: { createdAt: true },
  })
  return accepted?.createdAt ?? null
}

/** After `canAcceptUniqueTerms`. Throws if it can't be recorded: an acceptance is its record. */
export async function acceptUniqueTerms(actor: Actor, artistId: string): Promise<Date> {
  const before = await uniqueTermsAcceptedAt(artistId)
  if (before) return before
  const artist = await prisma.user.findUniqueOrThrow({
    where: { id: artistId },
    select: { name: true, lastName: true },
  })
  await recordAudit(
    actor,
    {
      action: 'artist.unique-terms',
      record: { type: 'artist', id: artistId, label: `${artist.name} ${artist.lastName}`.trim() },
      details: { terms: TERMS_VERSION },
    },
    { strict: true },
  )
  return (await uniqueTermsAcceptedAt(artistId)) ?? new Date()
}

// ── What the editor receives ──────────────────────────────────────────────

/**
 * The section for whoever may edit the artwork (the caller has checked `seesOwnerView`). Everybody
 * gets the price and the rate that applies; the override and its note only the super admin; the
 * addresses only the artist and the super admin, anyone else whether there is one.
 */
export async function readUniquePiece(
  actor: Actor,
  artwork: { id: string; userId: string; artworkType: string },
): Promise<UniquePieceView | null> {
  if (!canBeUnique(artwork.artworkType)) return null

  const [piece, pricing, termsAcceptedAt, hasPickup, ships, media] = await Promise.all([
    readStoredPiece(artwork.id),
    getOriginalsPricing(),
    uniqueTermsAcceptedAt(artwork.userId),
    hasPickupAddress(artwork.userId),
    shipsFromOf(artwork.id),
    viewsOf(artwork.id),
  ])

  return {
    enabled: piece.uniqueEnabled,
    review: piece.uniqueReview as UniqueReview,
    reviewNote: piece.uniqueReviewNote,
    submittedAt: piece.uniqueSubmittedAt?.toISOString() ?? null,
    status: piece.originalStatus,
    buyNowShown: piece.buyNowShown,
    priceCents: piece.priceCents,
    commissionPct: piece.commissionPctOverride ?? pricing.commissionPct,
    commissionSource: piece.commissionPctOverride === null ? 'general' : 'piece',
    buyNowCapCents: pricing.buyNowCapCents,
    packingType: isPackingType(piece.packingType) ? piece.packingType : null,
    displayCare: piece.displayCare,
    conditionNote: piece.conditionNote,
    termsAccepted: termsAcceptedAt !== null,
    canAcceptTerms: canAcceptUniqueTerms(actor, artwork.userId),
    pickup: hasPickup ? 'added' : 'missing',
    shipsFromOther: ships.other,
    uninsured: ships.country !== null && coverFrom(ships.country) === 'none',
    views: media,
    packing: {
      plan: piece.packingPlan,
      photos: piece.packingPhotoKeys.map(photoIdOf),
      approvedAt: piece.packingApprovedAt?.toISOString() ?? null,
    },
    canControl: can(actor.role, 'original.control'),
    ...(can(actor.role, 'original.control') && { sale: piece.uniqueSales[0] ?? null }),
    ...(canSetOriginalsTerms(actor) && {
      override: { pct: piece.commissionPctOverride, note: piece.commissionOverrideNote },
      generalPct: pricing.commissionPct,
    }),
    ...(canSeePickupAddress(actor, artwork.userId) && (await addressesOf(artwork))),
  }
}

/** For the server's own rules: is it an address of its own, and the country. Never sent as it is. */
async function shipsFromOf(artworkId: string): Promise<{ other: boolean; country: string | null }> {
  const row = await prisma.artwork.findUniqueOrThrow({
    where: { id: artworkId },
    select: { shipFromAddress: true, user: { select: { pickupAddress: true } } },
  })
  // Written only by a save, through parsePickupAddress.
  const address = (row.shipFromAddress ?? row.user.pickupAddress) as PickupAddress | null
  return { other: row.shipFromAddress !== null, country: address?.country ?? null }
}

/** Only after `canSeePickupAddress`. */
async function addressesOf(artwork: { id: string; userId: string }) {
  const [pickup, row, artist] = await Promise.all([
    readPickupAddress(artwork.userId),
    prisma.artwork.findUnique({ where: { id: artwork.id }, select: { shipFromAddress: true } }),
    prisma.user.findUnique({
      where: { id: artwork.userId },
      select: { name: true, lastName: true, email: true },
    }),
  ])
  return {
    pickupPlace: pickup.address && { city: pickup.address.city, country: pickup.address.country },
    // Written only by a save, through parsePickupAddress.
    shipFromAddress: (row?.shipFromAddress ?? null) as UniquePieceView['shipFromAddress'],
    addressForm: {
      contact: {
        name: artist ? `${artist.name} ${artist.lastName}`.trim() : '',
        email: artist?.email ?? '',
      },
      countries: [...PICKUP_COUNTRIES],
      // Decided here: the Maps key never reaches the browser (as the checkout).
      autocomplete: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    },
  }
}

/** The labels on the piece's photos. Not its videos': one labeled Detail is no photo of it. */
async function viewsOf(artworkId: string): Promise<string[]> {
  const media = await prisma.artworkMedia.findMany({
    where: { artworkId, kind: 'image', role: { not: null } },
    select: { role: true },
    distinct: ['role'],
  })
  return media.flatMap(({ role }) => role ?? [])
}

// ── What a save may change ────────────────────────────────────────────────

type ParsedPiece =
  | { ok: true; data: Prisma.ArtworkUpdateInput; audit: (artwork: SavedArtwork) => Promise<void> }
  | { ok: false; status: 400 | 403 | 409; error: string }
type SavedArtwork = { id: string; title: string | null }

const refuse = (status: 400 | 403 | 409, error: string) => ({ ok: false as const, status, error })

/**
 * The section's part of a save (`unique` in the body), checked key by key; a key that isn't sent
 * stays as it is. Anyone who may edit the artwork fills it in. Refused, never silently dropped: the
 * override from anyone but the super admin, an address from anyone but the artist and the super
 * admin, and what The Art Room alone decides (`original.control`).
 */
export function parseUniquePiece(
  actor: Actor,
  input: unknown,
  artwork: { userId: string; artworkType: string },
  piece: StoredPiece,
): ParsedPiece {
  if (!input || typeof input !== 'object') return refuse(400, 'That could not be read.')
  const raw = input as Record<string, unknown>
  const { artworkType } = artwork
  const sent = (key: string) => raw[key] !== undefined
  const onSale = isOriginalOnSale(piece)
  const inControl = can(actor.role, 'original.control')
  // It moves with its sale, not by hand (owner, 2026-12-14): released there, it's Available again.
  const sale = piece.uniqueSales[0]
  const held = sale && `This piece is in sale ${sale.ref}. Its status follows the sale.`
  const data: Prisma.ArtworkUpdateInput = {}
  const log: ((artwork: SavedArtwork) => Promise<void>)[] = []

  if (sent('enabled')) {
    const enabled = raw.enabled === true
    if (enabled && !canBeUnique(artworkType)) {
      return refuse(400, 'Only an image or an object can be sold as a unique piece.')
    }
    if (!enabled && onSale && !inControl) return refuse(409, ON_SALE_MESSAGES.originalOff)
    if (!enabled && held && inControl) return refuse(409, held)
    data.uniqueEnabled = enabled
    if (!enabled) {
      // Off is off sale and out of the queue: switched on again, it needs approval again.
      data.uniqueReview = 'draft'
      data.uniqueSubmittedAt = null
      data.uniqueApprovedAt = null
      data.uniqueApprovedById = null
      // Approved again one day, it starts as available.
      if (piece.originalStatus === 'unavailable') data.originalStatus = 'available'
    }
  }

  if (sent('priceCents')) {
    const price = raw.priceCents
    if (price !== null && !isValidPriceCents(price)) return refuse(400, INVALID_PRICE)
    if (price !== piece.priceCents) {
      const locked = priceLockReason(piece.originalStatus)
      if (locked) return refuse(409, locked)
      if (onSale && !inControl) return refuse(409, ON_SALE_MESSAGES.originalPrice)
      if (onSale && price === null) return refuse(400, 'A piece on sale needs a price.')
      data.priceCents = price
      log.push((artwork) =>
        recordPriceChanges(actor, artwork, [
          { variant: 'Original', from: piece.priceCents, to: price },
        ]),
      )
    }
  }

  if (sent('commissionPctOverride') || sent('commissionOverrideNote')) {
    if (!canSetOriginalsTerms(actor)) return refuse(403, ORIGINALS_TERMS_REFUSED)
    if (sent('commissionPctOverride')) {
      const pct = raw.commissionPctOverride
      if (pct !== null && !isValidGalleryCommissionPct(pct)) {
        return refuse(400, 'Enter a percentage from 0 to 100, with one decimal at most.')
      }
      if (pct !== piece.commissionPctOverride) {
        data.commissionPctOverride = pct
        const text = (value: number | null) =>
          value === null ? 'general rate' : formatCutPct(value)
        log.push((artwork) =>
          recordAudit(actor, {
            action: 'original.commission',
            record: { type: 'artwork', id: artwork.id, label: artwork.title },
            // Never the note: other admins read the log.
            details: { commission: `${text(piece.commissionPctOverride)} → ${text(pct)}` },
          }),
        )
      }
    }
    if (sent('commissionOverrideNote')) {
      const note = parseNote(raw.commissionOverrideNote)
      if (note === undefined) return refuse(400, TOO_LONG)
      data.commissionOverrideNote = note
    }
  }

  if (sent('originalStatus') || sent('buyNowShown')) {
    if (!inControl) return refuse(403, 'Only The Art Room can change this.')
    if (sent('originalStatus')) {
      const status = raw.originalStatus
      // Reserved comes with an order, never by hand.
      if (
        status !== 'available' &&
        status !== 'unavailable' &&
        status !== 'sold' &&
        status !== piece.originalStatus
      ) {
        return refuse(400, 'Choose Available, Not available or Sold.')
      }
      if (status !== piece.originalStatus) {
        if (held) return refuse(409, held)
        data.originalStatus = status as string
        log.push((artwork) =>
          recordAudit(actor, {
            action: 'original.status',
            record: { type: 'artwork', id: artwork.id, label: artwork.title },
            details: { status: `${piece.originalStatus} → ${status}` },
          }),
        )
      }
    }
    if (sent('buyNowShown')) data.buyNowShown = raw.buyNowShown === true
  }

  if (sent('shipFromAddress')) {
    if (!canSeePickupAddress(actor, artwork.userId)) return refuse(403, PICKUP_ADDRESS_REFUSED)
    if (raw.shipFromAddress === null) {
      data.shipFromAddress = Prisma.DbNull
    } else {
      const address = parsePickupAddress(raw.shipFromAddress)
      if (!address) return refuse(400, 'Please check the address this piece ships from.')
      data.shipFromAddress = address
    }
  }

  let packingType: PackingType | null = isPackingType(piece.packingType) ? piece.packingType : null
  if (sent('packingType')) {
    if (raw.packingType !== null && !isPackingType(raw.packingType)) {
      return refuse(400, 'Choose a packing type.')
    }
    if (raw.packingType !== packingType && piece.packingApprovedAt) {
      return refuse(409, PACKING_LOCKED)
    }
    packingType = raw.packingType
    data.packingType = packingType
  }

  if (sent('displayCare')) {
    const entries = parseDisplayCare(raw.displayCare, artworkType, packingType)
    if (!entries) return refuse(400, TOO_LONG)
    data.displayCare = entries
  }
  if (sent('conditionNote')) {
    const note = parseNote(raw.conditionNote)
    if (note === undefined) return refuse(400, TOO_LONG)
    data.conditionNote = note
  }
  if (sent('packingPlan')) {
    const plan = parseNote(raw.packingPlan, PACKING_PLAN_LIMIT)
    if (plan === undefined) {
      return refuse(400, `Describe the packing in up to ${PACKING_PLAN_LIMIT} characters.`)
    }
    if (plan !== piece.packingPlan) {
      if (piece.packingApprovedAt) return refuse(409, PACKING_LOCKED)
      data.packingPlan = plan
    }
  }

  return {
    ok: true,
    data,
    audit: async (artwork) => {
      for (const write of log) await write(artwork)
    },
  }
}

const TOO_LONG = `A note can be up to ${NOTE_LIMIT} characters.`

/** A note, null when empty; undefined when it isn't one. */
function parseNote(value: unknown, limit = NOTE_LIMIT): string | null | undefined {
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  const clean = sanitizeMultiline(value).trim()
  return clean.length > limit ? undefined : clean || null
}

/** The answers worth keeping: known ones, to the questions this piece is asked, once each. */
function parseDisplayCare(
  value: unknown,
  artworkType: string,
  packingType: PackingType | null,
): string[] | null {
  if (!Array.isArray(value) || value.length > 60) return null
  if (value.some((entry) => typeof entry !== 'string')) return null
  const sent = readAnswers(value as string[])
  const notes: Record<string, string> = {}
  for (const [id, note] of Object.entries(sent.notes)) {
    if (!takesNote(id)) continue
    const clean = id === CARE_NOTE ? sanitizeMultiline(note).trim() : sanitizeLine(note)
    if (clean.length > NOTE_LIMIT) return null
    notes[id] = clean
  }
  const { condition } = splitCondition(sent)
  const known = [...new Set(sent.chosen.filter(isCareOption))]
  const asked = new Set(
    questionsFor({ artworkType, packingType, chosen: known }).flatMap(({ options }) =>
      options.map(({ id }) => id),
    ),
  )
  return writeAnswers({
    chosen: [
      ...known.filter((id) => asked.has(id)),
      ...CONDITIONS.filter(({ id }) => id === condition).map(({ id }) => id),
    ],
    notes,
  })
}

// ── Available for sale ────────────────────────────────────────────────────

/**
 * The artist's own switch on a piece on sale (owner, 2026-12-14): off when it sells elsewhere, or
 * for any reason of theirs; on again without a new approval. Only between "available" and
 * "unavailable": out of Reserved or Sold, only The Art Room moves it.
 */
export async function setOriginalAvailability(
  actor: Actor,
  artwork: { id: string; title: string | null },
  available: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [from, to] = available ? ['unavailable', 'available'] : ['available', 'unavailable']
  const { count } = await prisma.artwork.updateMany({
    where: {
      id: artwork.id,
      uniqueEnabled: true,
      uniqueReview: 'approved',
      originalStatus: from,
    },
    data: { originalStatus: to },
  })
  if (count === 0) {
    const piece = await readStoredPiece(artwork.id)
    // Already so: pressed twice, or changed in another tab.
    if (isOriginalOnSale(piece) && piece.originalStatus === to) return { ok: true }
    return {
      ok: false,
      error:
        'Not changed: this piece is reserved, sold or no longer on sale. Reload the page to see, or write to The Art Room.',
    }
  }
  await recordAudit(actor, {
    action: 'original.status',
    record: { type: 'artwork', id: artwork.id, label: artwork.title },
    details: { status: `${from} → ${to}` },
  })
  return { ok: true }
}

// ── Send for approval ─────────────────────────────────────────────────────

export type SubmitResult =
  | { ok: true }
  | { ok: false; status: 400 | 409; error: string; missing?: string[] }

/**
 * `uniqueReview` → "submitted", from a draft or one sent back, and only with every step done: read
 * here from the database, never taken from the browser. UQ5 checks the same steps again before it
 * approves, since the piece can be edited while it waits.
 */
export async function submitOriginal(
  actor: Actor,
  artwork: { id: string; userId: string; title: string | null; artworkType: string },
): Promise<SubmitResult> {
  const piece = await readStoredPiece(artwork.id)
  if (!piece.uniqueEnabled || !canBeUnique(artwork.artworkType)) {
    return { ok: false, status: 400, error: 'Switch on Sell as unique piece first.' }
  }
  if (piece.uniqueReview === 'submitted' || piece.uniqueReview === 'approved') {
    return { ok: false, status: 409, error: 'This piece was already sent for approval.' }
  }
  const missing = (await pieceSteps(artwork, piece)).filter((step) => !step.done)
  if (missing.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Not sent yet. Still to do: ${missing.map(({ label }) => label).join('; ')}.`,
      missing: missing.map(({ id }) => id),
    }
  }
  // Only from the state it was judged in: two presses send it once.
  const { count } = await prisma.artwork.updateMany({
    where: { id: artwork.id, uniqueEnabled: true, uniqueReview: piece.uniqueReview },
    data: { uniqueReview: 'submitted', uniqueSubmittedAt: new Date(), uniqueReviewNote: null },
  })
  if (count === 0) {
    return { ok: false, status: 409, error: 'This piece was already sent for approval.' }
  }
  await recordAudit(actor, {
    action: 'original.submit',
    record: { type: 'artwork', id: artwork.id, label: artwork.title },
  })
  return { ok: true }
}

/** The checklist from what is stored. */
export async function pieceSteps(
  artwork: { id: string; userId: string; artworkType: string },
  piece: StoredPiece,
) {
  const [row, termsAcceptedAt, hasPickup, views] = await Promise.all([
    prisma.artwork.findUniqueOrThrow({
      where: { id: artwork.id },
      select: { technique: true, heightCm: true, widthCm: true, depthCm: true, weightKg: true },
    }),
    uniqueTermsAcceptedAt(artwork.userId),
    hasPickupAddress(artwork.userId),
    viewsOf(artwork.id),
  ])
  const { technique, ...sizes } = row
  const facts: PieceFacts = {
    artworkType: artwork.artworkType,
    termsAccepted: termsAcceptedAt !== null,
    pickup: hasPickup ? 'added' : 'missing',
    priceCents: piece.priceCents,
    materials: technique,
    ...sizes,
    packingType: isPackingType(piece.packingType) ? piece.packingType : null,
    ...splitCondition(readAnswers(piece.displayCare)),
    conditionNote: piece.conditionNote ?? '',
    views,
    packingPlan: piece.packingPlan ?? '',
    packingPhotos: piece.packingPhotoKeys.length,
  }
  return uniqueSteps(facts)
}
