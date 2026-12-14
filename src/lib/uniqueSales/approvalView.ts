import type { ArtworkMediaItem } from '@/lib/artwork/artworkMediaTypes'

import type { InsurerCover } from './insurer'
import type { UniqueReview, UniqueStep } from './piece'

/** One row of Admin › Sales › Unique pieces › To approve (docs/unique-sales UQ5). */
export type PieceToApprove = {
  id: string
  title: string
  imageUrl: string | null
  artist: string
  gallerist: string | null
  priceCents: number | null
  submittedAt: string | null
}

/** A piece as its review page shows it (./approval). Plain values, safe for the browser. */
export type PieceReview = {
  id: string
  title: string
  artworkType: string
  imageUrl: string | null
  artist: string
  gallerist: string | null

  review: UniqueReview
  /** "available" | "reserved" | "sold". */
  status: string
  submittedAt: string | null
  submittedBy: string | null
  approvedAt: string | null
  /** The last one, answered or not. */
  lastNote: { note: string; at: string; byName: string } | null

  priceCents: number | null
  commissionPct: number | null
  commissionSource: 'general' | 'piece'
  buyNowCapCents: number

  /** Rich text. */
  materials: string | null
  /** "80 × 60 × 3.5 cm". */
  size: string | null
  weightKg: number | null
  packing: string | null
  care: { title: string; text: string }[]
  /** null: not answered. */
  condition: string | null
  conditionNote: string | null
  media: ArtworkMediaItem[]
  /** How it's packed, when our insurer has to approve it (./packing), or has. */
  packingCheck: {
    needed: boolean
    plan: string | null
    /** By id, opened through /api/admin/unique-pieces/[id]/packing. */
    photos: string[]
    approvedAt: string | null
    approvalName: string | null
  } | null

  shipsFromOther: boolean
  /** Inquire to buy only: our insurer doesn't cover shipments from where it is. */
  uninsured: boolean
  /** "Porto, Portugal", for the super admin only; absent for another admin. */
  shipsFrom?: string | null
  /** With `shipsFrom`. */
  cover?: InsurerCover | null

  /** The same steps Send for approval checked: the piece can be edited while it waits. */
  steps: UniqueStep[]
  /** The super admin (`canApproveOriginals`). */
  canDecide: boolean
  /** What this page shows, as a fingerprint: an approval names it, so nothing unseen is approved. */
  seen: string
  /** The packing's own, which the insurer's approval names. */
  packingSeen: string
}

/** Who was written to about the decision, and whether the email went out. */
export type Told = { name: string; sent: boolean }
