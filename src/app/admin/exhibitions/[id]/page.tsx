import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminExhibitionReview } from '@/components/admin/exhibitions/AdminExhibitionReview'
import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import { loadExhibitionReview } from '@/lib/gallerists/review'

export const metadata: Metadata = {
  title: { absolute: 'Exhibition review — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Exhibitions › one exhibition's review and production (docs/gallerists G2). */
export default async function AdminExhibitionReviewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'exhibition.review')) notFound()
  const { id } = await params
  const review = await loadExhibitionReview(id)
  if (!review) notFound()
  return <AdminExhibitionReview review={review} />
}
