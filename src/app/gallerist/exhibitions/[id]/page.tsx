import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { GalleristExhibitionStatus } from '@/components/gallerist/GalleristExhibitionStatus'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristExhibition } from '@/lib/gallerists/overview'

export const metadata: Metadata = { title: 'Exhibition · Gallerist', robots: { index: false } }

/** One of her artists' exhibitions, with its stage (docs/gallerists G2). Anyone else's: 404. */
export default async function GalleristExhibitionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** `?ready=1`: from the list's Mark ready to publish…, the dialog opens at once. */
  searchParams: Promise<{ ready?: string }>
}) {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  const { id } = await params
  const detail = await loadGalleristExhibition(view.gallerist.id, id)
  if (!detail) notFound()
  const { ready } = await searchParams
  return <GalleristExhibitionStatus detail={detail} openMarkReady={ready === '1'} />
}
