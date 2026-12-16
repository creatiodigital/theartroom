import prisma from '@/lib/prisma'

import type { PickupAddress } from './pickupAddress'

/**
 * Reads of `User.pickupAddress`, which every other query leaves out (lib/userFields). Server only,
 * and only after `canSeePickupAddress`: the one page that shows it, the one save that writes it.
 */

export type StoredPickupAddress = {
  address: PickupAddress | null
  /** When it was last saved (ISO): a save says which version it started from. */
  updatedAt: string | null
}

export async function readPickupAddress(artistId: string): Promise<StoredPickupAddress> {
  const row = await prisma.user.findUnique({
    where: { id: artistId },
    select: { pickupAddress: true, pickupAddressUpdatedAt: true },
  })
  return {
    // Written only by the save, through parsePickupAddress.
    address: (row?.pickupAddress ?? null) as PickupAddress | null,
    updatedAt: row?.pickupAddressUpdatedAt?.toISOString() ?? null,
  }
}

/** Is one on file? Without reading it. */
export async function hasPickupAddress(artistId: string): Promise<boolean> {
  const row = await prisma.user.findUnique({
    where: { id: artistId },
    select: { pickupAddressUpdatedAt: true },
  })
  return Boolean(row?.pickupAddressUpdatedAt)
}
