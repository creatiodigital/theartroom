/**
 * What a visitor may know of an original (docs/unique-sales UQ6), client-safe. THE shape that leaves
 * the server: no address, no commission, no notes, and a price only when `publicPriceCents` says so.
 * Read by ./publicOriginals, for approved pieces only.
 */

import { coverFrom } from './insurer'

/**
 * "unavailable": its artist switched off "Available for sale" (owner, 2026-12-14). "sold_out" is the
 * same for a piece that could be bought at once: it takes the place of Buy original.
 */
export type OriginalStatus = 'available' | 'reserved' | 'unavailable' | 'sold_out' | 'sold'

/** Visitors read the same for both: "Sold out", as a button (owner, 2026-12-14). */
export const isSoldOut = (status: OriginalStatus): boolean =>
  status === 'sold_out' || status === 'sold'

/** The work's page: its print's, once one is on sale; until then the only one it has. */
export const artworkPath = (slug: string): string => `/artworks/${slug}`

/**
 * The original's page: its own when the work also sells as a print, sold out or not (owner,
 * 2026-12-14: buyers never see them mixed), or the work's only page.
 */
export const originalPath = (slug: string, hasPrintPage: boolean): string =>
  hasPrintPage ? `${artworkPath(slug)}/original` : artworkPath(slug)

export type PieceSize = {
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
}

export type PublicOriginal = {
  status: OriginalStatus
  /** Null: no price is shown (above the cap, hidden, or not available). */
  priceCents: number | null
  size: PieceSize
  weightKg: number | null
  /** One line a question: "Surface finish" / "Matte". Without the signature. */
  care: { title: string; text: string }[]
  signature: string | null
  condition: string | null
  /** In the artist's words. */
  conditionNote: string | null
  /** "Lisbon, Portugal": never more of the address. */
  shipsFrom: string | null
}

/** A piece's card on the Originals page. */
export type OriginalCard = {
  id: string
  /** Its page (`originalPath`). */
  href: string
  title: string
  artistName: string
  /** The account's last name: the Artist menu goes by it. */
  artistLastName: string
  year: string | null
  imageUrl: string | null
  originalWidth: number | null
  originalHeight: number | null
  /** The first line of its materials: "Oil on linen". */
  medium: string | null
  size: PieceSize
  status: OriginalStatus
  priceCents: number | null
}

type OfferedPiece = {
  priceCents: number | null
  buyNowShown: boolean
  originalStatus: string
  /** ISO code. Read for this, never given to a visitor as it is. */
  shipsFromCountry: string | null
}

/**
 * Sold at its price, with no need to ask: The Art Room shows it, at or under the Buy original cap, and
 * our insurer covers shipments from where it is (UQ8).
 */
const sellsAtItsPrice = (piece: OfferedPiece, capCents: number): boolean =>
  piece.priceCents !== null &&
  piece.buyNowShown &&
  piece.priceCents <= capCents &&
  coverFrom(piece.shipsFromCountry) !== 'none'

/**
 * The price a visitor sees (owner, 12 and 13 Dec): only while the piece is available and
 * `sellsAtItsPrice`. Otherwise it's told when they inquire. Null also means it can't be bought at
 * once: Buy original asks this, on the page and at every checkout step, which also asks
 * `canBuyAtOnce` (./insurer) with the buyer's country.
 */
export const publicPriceCents = (piece: OfferedPiece, capCents: number): number | null =>
  piece.originalStatus === 'available' && sellsAtItsPrice(piece, capCents) ? piece.priceCents : null

/** Where it stands, for a visitor. A stored status nobody knows is never "available". */
export const publicStatusOf = (piece: OfferedPiece, capCents: number): OriginalStatus => {
  const { originalStatus: status } = piece
  if (status === 'available' || status === 'reserved' || status === 'sold') return status
  return sellsAtItsPrice(piece, capCents) ? 'sold_out' : 'unavailable'
}

/** Available, then Reserved, then the ones switched off, then Sold. */
export const STATUS_ORDER: Record<OriginalStatus, number> = {
  available: 0,
  reserved: 1,
  unavailable: 2,
  sold_out: 2,
  sold: 3,
}

/** What an inquiry about a piece is about, told to the gallery with the message. */
export const INQUIRY_ABOUT = {
  original: 'The original',
  similar: 'Similar works (the original is sold)',
} as const
export type InquiryAbout = keyof typeof INQUIRY_ABOUT
export const isInquiryAbout = (value: unknown): value is InquiryAbout =>
  value === 'original' || value === 'similar'
