import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { GalleristArtists } from '@/components/gallerist/GalleristPages'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristOverview } from '@/lib/gallerists/overview'

export const metadata: Metadata = { title: 'Artists · Gallerist', robots: { index: false } }

export default async function GalleristArtistsPage() {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  return <GalleristArtists overview={await loadGalleristOverview(view.gallerist.id)} />
}
