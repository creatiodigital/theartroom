import type { Metadata } from 'next'

import { GuideHome } from '@/components/guide/GuideHome'

export const metadata: Metadata = {
  title: { absolute: 'Guide — The Art Room' },
  robots: { index: false, follow: false },
}

/** The gallerist pages' guide (docs/artist-guide): every article. The layout signs her in. */
export default function GalleristGuidePage() {
  return <GuideHome viewer="gallerist" />
}
