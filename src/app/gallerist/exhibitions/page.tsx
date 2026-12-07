import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { GalleristExhibitions } from '@/components/gallerist/GalleristPages'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristOverview } from '@/lib/gallerists/overview'

export const metadata: Metadata = { title: 'Exhibitions · Gallerist', robots: { index: false } }

export default async function GalleristExhibitionsPage({
  searchParams,
}: {
  searchParams: Promise<{ artist?: string }>
}) {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  const { artist } = await searchParams
  return (
    <GalleristExhibitions
      overview={await loadGalleristOverview(view.gallerist.id)}
      artistId={typeof artist === 'string' ? artist : null}
    />
  )
}
