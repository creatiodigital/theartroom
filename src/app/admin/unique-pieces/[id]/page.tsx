import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PieceReviewPage } from '@/components/admin/unique-pieces/PieceReviewPage'
import { RichText } from '@/components/ui/RichText'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { readPieceReview } from '@/lib/uniqueSales/approval'

export const metadata: Metadata = {
  title: { absolute: 'Unique piece — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin › Sales › Unique pieces › one piece, to approve or send back (docs/unique-sales UQ5). */
export default async function UniquePiecePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'original.control')) notFound()
  const piece = await readPieceReview(actor, (await params).id)
  if (!piece) notFound()
  return (
    <PieceReviewPage
      piece={piece}
      // Sanitized here, on the server.
      materials={piece.materials && <RichText variant="compact" content={piece.materials} />}
    />
  )
}
