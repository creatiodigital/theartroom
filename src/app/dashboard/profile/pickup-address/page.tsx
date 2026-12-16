import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { PickupAddressPage } from '@/components/dashboard/profile/PickupAddress'
import { getActor } from '@/lib/gallerists/actor'
import { canSeePickupAddress, effectiveIdOf } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'
import { PICKUP_COUNTRIES } from '@/lib/uniqueSales/parsePickupAddress'
import { readPickupAddress } from '@/lib/uniqueSales/pickupAddressStore'

export const metadata: Metadata = {
  title: { absolute: 'Pickup address for originals — The Art Room' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/**
 * docs/unique-sales UQ3. The one place an artist's pickup address leaves the server, and only for
 * those `canSeePickupAddress` allows: it goes through no API.
 */
const PickupAddress = async () => {
  const actor = await getActor()
  if (!actor) redirect('/dashboard/login')
  const artistId = effectiveIdOf(actor)
  if (!canSeePickupAddress(actor, artistId)) return <PickupAddressPage access={null} />

  const [stored, artist] = await Promise.all([
    readPickupAddress(artistId),
    prisma.user.findUnique({
      where: { id: artistId },
      select: { name: true, lastName: true, email: true },
    }),
  ])
  return (
    <PickupAddressPage
      // The super admin may go from one artist to the next: never one's form for another.
      key={artistId}
      access={{
        artistId,
        ...stored,
        contact: {
          name: artist ? `${artist.name} ${artist.lastName}`.trim() : '',
          email: artist?.email ?? '',
        },
        countries: [...PICKUP_COUNTRIES],
        // Decided here: the Maps key never reaches the browser (as the checkout).
        autocomplete: Boolean(process.env.GOOGLE_MAPS_API_KEY),
      }}
    />
  )
}

export default PickupAddress
