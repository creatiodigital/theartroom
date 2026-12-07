'use client'

import { useRouter } from 'next/navigation'

import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'

export type PayoutsView = 'artists' | 'gallerists'

/** The page's sub, the same in both views. */
export const PAYOUTS_SUB =
  'Every payout released to an artist or a gallerist, for tax records and accounting. Newest first.'

/**
 * Payouts' Artists / Gallerists switch (docs/gallerist-cut GC4, admin-gallerist-payouts.dc.html):
 * Artists is the page as it was; Gallerists, their monthly statements (`?view=gallerists`).
 */
export function PayoutsSwitch({ value }: { value: PayoutsView }) {
  const router = useRouter()
  return (
    <SegmentedControl<PayoutsView>
      label="Payouts to"
      options={[
        { id: 'artists', label: 'Artists' },
        { id: 'gallerists', label: 'Gallerists' },
      ]}
      value={value}
      onChange={(view) =>
        router.push(view === 'gallerists' ? '/admin/payouts?view=gallerists' : '/admin/payouts')
      }
    />
  )
}
