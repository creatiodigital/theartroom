import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminGallerists } from '@/components/admin/gallerists/AdminGallerists'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { loadGallerists } from '@/lib/gallerists/team'

export const metadata: Metadata = {
  title: { absolute: 'Gallerists — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Team › Gallerists (docs/gallerists G6, admin-gallerists.dc.html). Admin only. */
export default async function GalleristsPage() {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'gallerist.manage')) notFound()
  const { rows, onlineCount } = await loadGallerists(actor.id)
  return <AdminGallerists rows={rows} onlineCount={onlineCount} />
}
