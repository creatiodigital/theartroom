import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ToApprove } from '@/components/admin/unique-pieces/ToApprove'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { getOriginalsPricing } from '@/lib/settings'
import { listToApprove } from '@/lib/uniqueSales/approval'

export const metadata: Metadata = {
  title: { absolute: 'Unique pieces — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/**
 * Admin › Sales › Unique pieces (docs/unique-sales UQ5, AdminUniqueSales.dc.html): the originals
 * waiting for approval. Their sales get their own tabs in phase 2. Every admin reads it; only the
 * super admin decides.
 */
export default async function UniquePiecesPage() {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'original.control')) notFound()
  const [pieces, pricing] = await Promise.all([listToApprove(), getOriginalsPricing()])
  return <ToApprove pieces={pieces} commissionSet={pricing.commissionPct !== null} />
}
