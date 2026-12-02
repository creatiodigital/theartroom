import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminGalleristDetail } from '@/components/admin/gallerists/AdminGalleristDetail'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { loadAssignChoices, loadGalleristDetail } from '@/lib/gallerists/team'

export const metadata: Metadata = {
  title: { absolute: 'Gallerist — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Team › Gallerists › one (docs/gallerists G6, admin-gallerist-detail.dc.html). */
export default async function GalleristPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'gallerist.manage')) notFound()
  const { id } = await params
  const [detail, choices] = await Promise.all([
    loadGalleristDetail(actor.id, id),
    loadAssignChoices(),
  ])
  if (!detail) notFound()
  const others = choices.gallerists
    .filter((g) => g.id !== id)
    .map((g) => ({ id: g.id, name: g.invited ? `${g.name} (invited)` : g.name }))
  return <AdminGalleristDetail detail={detail} others={others} />
}
