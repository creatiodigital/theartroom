import type { Metadata } from 'next'

import { GuideHome } from '@/components/guide/GuideHome'

export const metadata: Metadata = {
  title: { absolute: 'Guide — The Art Room' },
  robots: { index: false, follow: false },
}

/** The artist studio's guide (docs/artist-guide). Behind the studio's sign-in. */
export default function StudioGuidePage() {
  return <GuideHome viewer="artist" />
}
