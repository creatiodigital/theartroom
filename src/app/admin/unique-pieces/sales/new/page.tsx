import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { StartSale } from '@/components/admin/unique-pieces/StartSale'
import { getActor } from '@/lib/gallerists/actor'
import { canManageOriginalSales } from '@/lib/gallerists/permissions'
import { readInquiryForSale } from '@/lib/inquiry/inquiries'
import { readSaleStart } from '@/lib/uniqueSales/saleRead'

export const metadata: Metadata = {
  title: { absolute: 'Start a sale — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Start a sale of an original, by hand or from an inquiry (`?inquiry=`; docs/unique-sales UQ11). */
export default async function StartSalePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  if (!actor || !canManageOriginalSales(actor)) notFound()
  const { inquiry } = await searchParams
  const [start, asked] = await Promise.all([
    readSaleStart(),
    typeof inquiry === 'string' ? readInquiryForSale(inquiry) : null,
  ])
  return <StartSale {...start} inquiry={asked} />
}
