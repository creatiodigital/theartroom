import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { UniquePieces, type UniquePiecesTab } from '@/components/admin/unique-pieces/UniquePieces'
import { getActor } from '@/lib/gallerists/actor'
import { can, canManageOriginalSales } from '@/lib/gallerists/permissions'
import { getOriginalsPricing, originalsOnSale } from '@/lib/settings'
import { listToApprove } from '@/lib/uniqueSales/approval'
import { SALE_TABS } from '@/lib/uniqueSales/sale'
import { listSales } from '@/lib/uniqueSales/saleRead'

export const metadata: Metadata = {
  title: { absolute: 'Unique pieces — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/**
 * Admin › Sales › Unique pieces (docs/unique-sales UQ5, UQ10; AdminUniqueSales.dc.html): the
 * originals waiting for approval, and every sale by its stage (`?tab=`). Every admin reads it; only
 * the super admin decides.
 */
export default async function UniquePiecesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'original.control')) notFound()
  const [{ tab }, pieces, sales, pricing, onSale] = await Promise.all([
    searchParams,
    listToApprove(),
    listSales(actor),
    getOriginalsPricing(),
    originalsOnSale(),
  ])
  const asked: UniquePiecesTab | undefined =
    tab === 'to-approve' ? tab : SALE_TABS.find(({ id }) => id === tab)?.id
  return (
    <UniquePieces
      pieces={pieces}
      sales={sales}
      // Without one: what waits for approval, or else the open sales.
      tab={asked ?? (pieces.length > 0 || sales.length === 0 ? 'to-approve' : 'open')}
      commissionSet={pricing.commissionPct !== null}
      canManage={canManageOriginalSales(actor)}
      onSale={onSale}
    />
  )
}
