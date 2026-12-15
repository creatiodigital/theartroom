import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AdminInquiries } from '@/components/admin/inquiries/AdminInquiries'
import { getActor } from '@/lib/gallerists/actor'
import { can, canDeleteInquiries, canManageOriginalSales } from '@/lib/gallerists/permissions'
import { listInquiries } from '@/lib/inquiry/inquiries'

export const metadata: Metadata = {
  title: { absolute: 'Inquiries — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin › Sales › Inquiries (docs/unique-sales UQ10): what buyers asked from an artwork's page. */
export default async function InquiriesPage() {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'original.control')) notFound()
  return (
    <AdminInquiries
      inquiries={await listInquiries()}
      canStart={canManageOriginalSales(actor)}
      canDelete={canDeleteInquiries(actor)}
    />
  )
}
