import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { OriginalSalePage } from '@/components/dashboard/OriginalSales/OriginalSalePage'
import { getEffectiveUserId } from '@/lib/authUtils'
import { readArtistOriginalSale } from '@/lib/uniqueSales/artistSale'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'Sale of an original — The Art Room' },
  robots: { index: false, follow: false },
}

type PageProps = { params: Promise<{ id: string }> }

/** One sale of the studio's artist's original (docs/unique-sales UQ21); anyone else's is not found. */
export default async function Page({ params }: PageProps) {
  const { userId } = await getEffectiveUserId()
  const sale = userId ? await readArtistOriginalSale(userId, (await params).id) : null
  if (!sale) notFound()
  return <OriginalSalePage sale={sale} />
}
