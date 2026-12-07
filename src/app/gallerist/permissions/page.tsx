import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { PermissionsGuide } from '@/components/gallerist/PermissionsGuide'
import { getGalleristView } from '@/lib/gallerists/actor'

export const metadata: Metadata = {
  title: 'What gallerists can do',
  robots: { index: false },
}

export default async function GalleristPermissionsPage() {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  return <PermissionsGuide seesSales={view.gallerist.galleristCutEnabled} />
}
