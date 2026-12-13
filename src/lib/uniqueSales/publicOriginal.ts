/**
 * What a visitor may know of an original (docs/unique-sales UQ6), client-safe. THE shape that leaves
 * the server: no address, no commission, no notes, and a price only when `publicPriceCents` says so.
 * Read by ./publicOriginals, for approved pieces only.
 */

export type OriginalStatus = 'available' | 'reserved' | 'sold'

export const originalStatusOf = (status: string): OriginalStatus =>
  status === 'sold' || status === 'reserved' ? status : 'available'

export type PieceSize = {
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
}

export type PublicOriginal = {
  status: OriginalStatus
  /** Null: no price is shown (above the cap, hidden, reserved or sold). */
  priceCents: number | null
  size: PieceSize
  /** With its frame; null when there is none, or its size isn't known. */
  framed: PieceSize | null
  weightKg: number | null
  /** One line a question: "Surface finish" / "Matte". Without the signature. */
  care: { title: string; text: string }[]
  signature: string | null
  condition: string | null
  /** The marks, in the artist's words. */
  conditionNote: string | null
  /** "Lisbon, Portugal": never more of the address. */
  shipsFrom: string | null
}

/** A piece's card on the Originals page. */
export type OriginalCard = {
  id: string
  slug: string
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
  /** A print of it can be ordered today. */
  hasPrint: boolean
}

/**
 * The price a visitor sees (owner, 12 and 13 Dec): only while the piece is available, The Art Room
 * shows it, and it's at or under the Buy now cap. Above the cap it's told when they inquire.
 */
export const publicPriceCents = (
  piece: { priceCents: number | null; buyNowShown: boolean; originalStatus: string },
  capCents: number,
): number | null =>
  piece.priceCents !== null &&
  piece.buyNowShown &&
  originalStatusOf(piece.originalStatus) === 'available' &&
  piece.priceCents <= capCents
    ? piece.priceCents
    : null

/** Available, then Reserved, then Sold. */
export const STATUS_ORDER: Record<OriginalStatus, number> = { available: 0, reserved: 1, sold: 2 }

/** What an inquiry about a piece is about, told to the gallery with the message. */
export const INQUIRY_ABOUT = {
  original: 'The original',
  similar: 'Similar works (the original is sold)',
} as const
export type InquiryAbout = keyof typeof INQUIRY_ABOUT
export const isInquiryAbout = (value: unknown): value is InquiryAbout =>
  value === 'original' || value === 'similar'
