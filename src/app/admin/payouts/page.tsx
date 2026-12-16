import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminPayouts } from '@/components/admin/payouts'
import { GalleristPayouts } from '@/components/admin/payouts/GalleristPayouts'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { madridToday } from '@/lib/galleristCut/salesView'
import { loadStatements } from '@/lib/galleristCut/statementList'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { countPayableSales } from '@/lib/uniqueSales/salePayout'

export const metadata: Metadata = {
  title: { absolute: 'Payouts — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/**
 * Admin · Payouts: the artists' payouts, or (`?view=gallerists`, docs/gallerist-cut GC4) the
 * gallerists' monthly statements, read here on the server for the admin only.
 */
export default async function AdminPayoutsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  if ((await searchParams).view !== 'gallerists')
    return <AdminPayouts originalsWaiting={actor ? await countPayableSales() : 0} />
  if (!actor || !can(actor.role, 'gallerist.cuts')) notFound()
  const now = new Date()
  const statements = await loadStatements(now)
  return (
    <GalleristPayouts
      statements={statements}
      year={madridToday(now).year}
      today={madridDate(now)}
    />
  )
}
