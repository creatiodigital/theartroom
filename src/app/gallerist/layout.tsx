import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'

import { GalleristLayout } from '@/components/gallerist/shell'
import { getGalleristView, isAdminAsGallerist } from '@/lib/gallerists/actor'

export const dynamic = 'force-dynamic'

/**
 * Every /gallerist page (docs/gallerists G1): a signed-in gallerist's own pages, or an admin
 * viewing as a gallerist. Anyone else goes to their studio.
 */
export default async function GalleristRouteLayout({ children }: { children: ReactNode }) {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  const { gallerist, actor } = view
  return (
    <GalleristLayout
      value={{
        gallerist: {
          id: gallerist.id,
          name: gallerist.name,
          lastName: gallerist.lastName,
          profileImageUrl: gallerist.profileImageUrl,
          isArtist: gallerist.userType === 'artist',
          seesSales: gallerist.galleristCutEnabled,
        },
        adminView: isAdminAsGallerist(actor),
      }}
    >
      {children}
    </GalleristLayout>
  )
}
