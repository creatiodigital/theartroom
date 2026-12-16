'use server'

import { revalidatePath } from 'next/cache'

import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import {
  canSeePickupAddress,
  effectiveIdOf,
  PICKUP_ADDRESS_REFUSED,
} from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { parsePickupAddress } from '@/lib/uniqueSales/parsePickupAddress'
import type { PickupAddress } from '@/lib/uniqueSales/pickupAddress'

export type SavePickupAddressInput = {
  /** Whose address the form was opened for. */
  artistId: string
  /** `updatedAt` as the form was opened with. */
  seenAt: string | null
  address: PickupAddress
}

export type SavePickupAddressResult = { ok: true; updatedAt: string } | { ok: false; error: string }

const refuse = (error: string) => ({ ok: false as const, error })

/**
 * Saves an artist's pickup address (docs/unique-sales UQ3). Anyone signed in can post this, so the
 * rule, whose address it is and the address itself are all checked here.
 */
export async function savePickupAddress(
  input: SavePickupAddressInput,
): Promise<SavePickupAddressResult> {
  try {
    const actor = await getActor()
    const artistId = actor && effectiveIdOf(actor)
    if (!artistId || !canSeePickupAddress(actor, artistId)) return refuse(PICKUP_ADDRESS_REFUSED)

    // The super admin may have switched to another artist in another tab: never one artist's
    // address onto another.
    if (input?.artistId !== artistId) {
      return refuse('You’re now viewing another artist. Reload the page and try again.')
    }

    const address = parsePickupAddress(input.address)
    if (!address) return refuse('Please check the address and try again.')

    // Only over the version the form started from.
    const seenAt = typeof input.seenAt === 'string' ? new Date(input.seenAt) : null
    const updatedAt = new Date()
    const { count } = await prisma.user.updateMany({
      where: { id: artistId, pickupAddressUpdatedAt: seenAt },
      data: { pickupAddress: address, pickupAddressUpdatedAt: updatedAt },
    })
    if (count === 0) {
      return refuse('This address was changed while you had it open. Reload the page to see it.')
    }

    const artist = await prisma.user.findUnique({
      where: { id: artistId },
      select: { name: true, lastName: true },
    })
    // That it changed. Never the address: other admins read the log.
    await recordAudit(actor, {
      action: 'artist.pickup-address',
      record: {
        type: 'artist',
        id: artistId,
        label: artist ? `${artist.name} ${artist.lastName}`.trim() : null,
      },
    })
    revalidatePath('/dashboard/profile')
    return { ok: true, updatedAt: updatedAt.toISOString() }
  } catch (error) {
    // A database error quotes the values it was given: report its kind only.
    captureError(
      new Error(`Pickup address not saved: ${error instanceof Error ? error.name : ''}`),
      {
        flow: 'admin',
        stage: 'pickup-address-save',
      },
    )
    return refuse('Something went wrong. Please try again.')
  }
}
