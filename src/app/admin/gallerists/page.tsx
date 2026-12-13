import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminGallerists } from '@/components/admin/gallerists/AdminGallerists'
import { getActor } from '@/lib/gallerists/actor'
import { can, canSetOriginalsTerms } from '@/lib/gallerists/permissions'
import { loadAssignChoices } from '@/lib/gallerists/team'
import { currentMadridYear, loadCutPanel } from '@/lib/galleristCut/panel'

export const metadata: Metadata = {
  title: { absolute: 'Gallerists — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** A year from `?year=`, else this one (in the gallery's time zone). */
const yearFrom = (value: string | string[] | undefined) => {
  const year = Number(Array.isArray(value) ? value[0] : value)
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : currentMadridYear()
}

/**
 * Admin · Team › Gallerists: the cuts panel (docs/gallerist-cut GC2, admin-cuts.dc.html) over the
 * gallerists list (docs/gallerists G6). Admin only.
 */
export default async function GalleristsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'gallerist.manage') || !can(actor.role, 'gallerist.cuts')) {
    notFound()
  }
  const year = yearFrom((await searchParams).year)
  const [panel, choices] = await Promise.all([loadCutPanel(actor.id, year), loadAssignChoices()])
  const targets = choices.gallerists.map((g) => ({
    id: g.id,
    name: g.invited ? `${g.name} (invited)` : g.name,
    cutEnabled: g.cutEnabled,
  }))
  return (
    <AdminGallerists
      canSetOriginals={canSetOriginalsTerms(actor)}
      panel={panel}
      targets={targets}
    />
  )
}
