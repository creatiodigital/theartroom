import type { Metadata } from 'next'

import { PermissionsGuide } from '@/components/gallerist/PermissionsGuide'

export const metadata: Metadata = {
  title: 'What gallerists can do',
  robots: { index: false },
}

export default function GalleristPermissionsPage() {
  return <PermissionsGuide />
}
