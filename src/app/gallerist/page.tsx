import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { GalleristHome } from '@/components/gallerist/GalleristPages'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristOverview } from '@/lib/gallerists/overview'

export const metadata: Metadata = { title: 'Gallerist', robots: { index: false } }

export default async function GalleristHomePage() {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  const overview = await loadGalleristOverview(view.gallerist.id)
  return <GalleristHome overview={overview} firstName={view.gallerist.name} />
}
