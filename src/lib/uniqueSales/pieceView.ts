import type { PackingType, UniqueReview } from './piece'
import type { PickupAddress } from './pickupAddress'

/**
 * The section as the editor receives it (`uniquePiece` in the artwork's own read, ./pieceStore).
 * The optional parts are simply absent for whoever may not have them.
 */
export type UniquePieceView = {
  enabled: boolean
  review: UniqueReview
  /** The gallery's note when it sends a piece back (UQ5). */
  reviewNote: string | null
  submittedAt: string | null
  /** "available" | "unavailable" | "reserved" | "sold". */
  status: string
  buyNowShown: boolean
  /** What buyers pay. */
  priceCents: number | null
  /** The rate that applies to this piece; null until the general one is set. */
  commissionPct: number | null
  commissionSource: 'general' | 'piece'
  buyNowCapCents: number
  packingType: PackingType | null
  displayCare: string[]
  conditionNote: string | null
  termsAccepted: boolean
  /** The artist, or the super admin for them (`canAcceptUniqueTerms`). */
  canAcceptTerms: boolean
  pickup: 'added' | 'missing'
  /** It ships from an address of its own. */
  shipsFromOther: boolean
  /**
   * Our insurer doesn't cover shipments from where it is (./insurer): Inquire to buy only. All that
   * whoever may not see the address learns of it.
   */
  uninsured: boolean
  /** The labels on its photos and videos. */
  views: string[]
  /** How it's packed, for our insurer (./packing): its photos by id, opened through their own route. */
  packing: {
    plan: string | null
    photos: string[]
    /** The insurer approved it, so it can't change. Never by whom, nor the file. */
    approvedAt: string | null
  }
  /** This viewer sets its status and Show Buy original, and its price once on sale (`original.control`). */
  canControl: boolean

  // ── With `canControl` only ──
  /** The sale that holds the piece (docs/unique-sales UQ11): its status follows it. */
  sale?: { id: string; ref: string } | null

  // ── The super admin only ──
  override?: { pct: number | null; note: string | null }
  generalPct?: number | null

  // ── The artist and the super admin only (`canSeePickupAddress`) ──
  pickupPlace?: { city: string; country: string } | null
  shipFromAddress?: PickupAddress | null
  addressForm?: {
    contact: { name: string; email: string }
    countries: string[]
    autocomplete: boolean
  }
}
