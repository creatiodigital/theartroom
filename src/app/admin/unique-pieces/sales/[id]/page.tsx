import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SaleRecord } from '@/components/admin/unique-pieces/sale/SaleRecord'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { readSale } from '@/lib/uniqueSales/saleRead'

export const metadata: Metadata = {
  title: { absolute: 'Sale of an original — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin › Sales › Unique pieces › one sale (docs/unique-sales UQ11). Every admin reads it. */
export default async function UniqueSalePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'original.control')) notFound()
  const sale = await readSale(actor, (await params).id)
  if (!sale) notFound()
  return <SaleRecord sale={sale} />
}
