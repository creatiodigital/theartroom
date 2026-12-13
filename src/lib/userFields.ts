import type { Prisma } from '@/generated/prisma'

/**
 * An artist's pickup address for originals (docs/unique-sales UQ1): only for the artist, The Art
 * Room and the courier, never gallerists or the public. The Prisma client leaves it out of EVERY
 * query (src/lib/prisma.ts); a query that needs it names it (`select: { pickupAddress: true }`).
 */
export const PRIVATE_USER_OMIT = {
  pickupAddress: true,
} satisfies Prisma.UserOmit
