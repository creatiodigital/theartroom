import type { Metadata } from 'next'

import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { SalesPage } from '@/components/dashboard/Sales'
import { OriginalSalesList } from '@/components/dashboard/OriginalSales/OriginalSalesList'
import { getEffectiveUserId } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { canSeeSales } from '@/lib/gallerists/permissions'
import { listArtistOriginalSales } from '@/lib/uniqueSales/artistSale'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Print sales — The Art Room' },
  robots: { index: false, follow: false },
}

/**
 * The studio's sales: its originals being sold (docs/unique-sales UQ21), above the prints. A gallerist
 * viewing as her artist sees the originals only: the prints stay the artist's own (docs/gallerists).
 */
export default async function Sales() {
  const [{ userId }, actor] = await Promise.all([getEffectiveUserId(), getActor()])
  const rows = userId ? await listArtistOriginalSales(userId) : []
  const originals = rows.length > 0 ? <OriginalSalesList rows={rows} /> : null
  if (actor && !canSeeSales(actor)) {
    return (
      <div className={page.page}>
        <AdminPageHeader
          title="Sales of originals"
          description={originals ? undefined : 'None of their originals is being sold.'}
        />
        {originals}
      </div>
    )
  }
  return <SalesPage originals={originals} />
}
