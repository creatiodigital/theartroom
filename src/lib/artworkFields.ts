import type { Prisma } from '@/generated/prisma'

/**
 * What only the artwork editor reads (the owner, whoever views as them, an admin), never a public
 * read: a raw 3D scan's details and who uploaded or optimized the model (docs/gallerists G4); the
 * master's "Original received" card (G5). The scan's date stays public: the 3D editor's Objects
 * list reads it from the public list ("Needs optimization").
 */
export const EDITOR_ONLY_FIELDS = {
  rawModelFileName: true,
  rawModelSizeBytes: true,
  rawModelTriangles: true,
  rawModelUploadedByName: true,
  modelUploadedByName: true,
  originalFileName: true,
  originalUploadedAt: true,
  originalUploadedByName: true,
} as const satisfies Prisma.ArtworkSelect

/**
 * Master-original fields that must NEVER appear on a public artwork read.
 * `originalImageUrl` points at the 60MB+ print master on the public R2 bucket
 * (key secrecy is its only protection); the sibling metadata columns are print
 * internals. Single source of truth so a future sensitive column is stripped
 * everywhere by editing one place. Fulfillment reads the master server-side and
 * does not go through these public endpoints.
 */
export const PUBLIC_ARTWORK_OMIT = {
  originalImageUrl: true,
  originalSizeBytes: true,
  originalDpi: true,
  originalFormat: true,
  ...EDITOR_ONLY_FIELDS,
} satisfies Prisma.ArtworkOmit

/**
 * A unique piece's private fields (docs/unique-sales UQ1). The Prisma client leaves them out of
 * EVERY query (src/lib/prisma.ts), so no page or API returns them by accident, whatever it selects
 * or spreads. A query that needs one names it (`omit: { priceCents: false }` or a `select`).
 *
 *   - The piece's price: public only once approved and at or under the Buy original cap, so a public
 *     read names it only after checking both. The artist, their gallerist and the admin see it.
 *   - The lowest price and the commission override with its note: the admin only, never the artist
 *     or the gallerist.
 *   - The gallery's review note, the address it ships from and the artist's own price when sold
 *     elsewhere: never the public.
 */
export const PRIVATE_ARTWORK_OMIT = {
  priceCents: true,
  lowestPriceCents: true,
  commissionPctOverride: true,
  commissionOverrideNote: true,
  uniqueReviewNote: true,
  shipFromAddress: true,
  soldElsewherePriceCents: true,
  // The rest of the section (UQ4): nothing of a piece is public before it is approved, so a public
  // read (UQ6) names these only after checking that. The editor gets them in `uniquePiece`.
  uniqueEnabled: true,
  uniqueReview: true,
  uniqueSubmittedAt: true,
  uniqueApprovedAt: true,
  uniqueApprovedById: true,
  buyNowShown: true,
  packingType: true,
  // How a fragile piece is packed and the insurer's approval of it (UQ8).
  packingPlan: true,
  packingPhotoKeys: true,
  packingApprovalKey: true,
  packingApprovalFileName: true,
  packingApprovedAt: true,
  displayCare: true,
  conditionNote: true,
  // A raw 3D scan's and a master's place in the private bucket (docs/gallerists G4, G5): only the
  // routes that store them and the admin's downloads name them, to sign a 5-minute link.
  rawModelKey: true,
  originalKey: true,
} satisfies Prisma.ArtworkOmit
