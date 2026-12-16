import type { PackingType } from './piece'

/**
 * The packing our insurer approves in writing before a piece can ship (docs/unique-sales UQ8): its
 * artist describes it and photographs it, the super admin keeps the approval. Asked when the piece is
 * listed and never after a sale, so no buyer waits for it. Pure and client-safe.
 */

export const PACKING_PLAN_LIMIT = 1000
export const PACKING_PHOTOS_MAX = 6
/** What one request to the server can carry. */
export const PACKING_FILE_MAX_BYTES = 4 * 1024 * 1024

export const PACKING_LOCKED =
  'Our insurer approved this packing, so it can’t change. Write to The Art Room if it has to.'
export const PACKING_NOT_APPROVED = 'Upload the insurer’s approval of its packing first.'

/**
 * A sculpture, or a work with glass or any fragile part, a framed one under glass included. "Framed,
 * with glass or acrylic" counts as glass until the answers say acrylic.
 */
export function needsPackingApproval({
  artworkType,
  packingType,
  chosen,
}: {
  artworkType: string
  packingType: PackingType | null
  /** The answers of Display and care (./piece). */
  chosen: readonly string[]
}): boolean {
  return (
    artworkType === 'object' ||
    packingType === 'sculpture' ||
    chosen.includes('glass') ||
    chosen.includes('fragile_yes') ||
    (packingType === 'framed_glazed' && !chosen.includes('acrylic'))
  )
}
