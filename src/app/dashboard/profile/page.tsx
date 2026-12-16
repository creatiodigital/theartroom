import { DashboardProfilePage, type PickupStatus } from '@/components/dashboard/profile'
import { getActor } from '@/lib/gallerists/actor'
import { canSeePickupAddress, effectiveIdOf } from '@/lib/gallerists/permissions'
import { hasPickupAddress } from '@/lib/uniqueSales/pickupAddressStore'

const DashboardProfile = async () => {
  // Whether the artist's pickup address is on file, never what it is (docs/unique-sales UQ3).
  const actor = await getActor()
  let pickup: PickupStatus = 'private'
  const artistId = actor && effectiveIdOf(actor)
  if (artistId && canSeePickupAddress(actor, artistId)) {
    pickup = (await hasPickupAddress(artistId)) ? 'added' : 'missing'
  }
  return <DashboardProfilePage pickup={pickup} />
}

export default DashboardProfile
