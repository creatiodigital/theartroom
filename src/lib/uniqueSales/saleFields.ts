import type { Prisma } from '@/generated/prisma'

/**
 * An original's sale (docs/unique-sales UQ9), what the Prisma client leaves out of EVERY query
 * (src/lib/prisma.ts): the gallerist and their cut, which the artist never sees, and whether the
 * commission was the piece's own, which only the super admin does. A query that needs one names it.
 */
export const PRIVATE_SALE_OMIT = {
  galleristUserId: true,
  galleristCutPct: true,
  galleristCents: true,
  commissionSource: true,
} satisfies Prisma.UniqueSaleOmit

/** Where buyers pay by bank transfer: read only by a sale's record and its setting. */
export const PRIVATE_SETTINGS_OMIT = { bankTransfer: true } satisfies Prisma.SiteSettingsOmit
