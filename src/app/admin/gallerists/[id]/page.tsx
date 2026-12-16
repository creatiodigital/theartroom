import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminGalleristDetail } from '@/components/admin/gallerists/AdminGalleristDetail'
import { getActor } from '@/lib/gallerists/actor'
import { can, canSetOriginalsTerms } from '@/lib/gallerists/permissions'
import { loadAssignChoices, loadGalleristDetail } from '@/lib/gallerists/team'
import { currentMadridYear, loadCutPanel } from '@/lib/galleristCut/panel'

export const metadata: Metadata = {
  title: { absolute: 'Gallerist — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Team › Gallerists › one (docs/gallerists G6, admin-gallerist-detail.dc.html). */
export default async function GalleristPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'gallerist.manage') || !can(actor.role, 'gallerist.cuts')) {
    notFound()
  }
  const { id } = await params
  const year = currentMadridYear()
  const [detail, choices, panel] = await Promise.all([
    loadGalleristDetail(actor.id, id),
    loadAssignChoices(),
    loadCutPanel(actor.id, year),
  ])
  if (!detail) notFound()
  const others = choices.gallerists
    .filter((g) => g.id !== id)
    .map((g) => ({
      id: g.id,
      name: g.invited ? `${g.name} (invited)` : g.name,
      cutEnabled: g.cutEnabled,
    }))
  return (
    <AdminGalleristDetail
      canSetOriginals={canSetOriginalsTerms(actor)}
      detail={detail}
      others={others}
      cuts={{
        group: panel.groups.find((g) => g.gallerist.id === id) ?? null,
        year,
        rates: panel.rates,
      }}
    />
  )
}
