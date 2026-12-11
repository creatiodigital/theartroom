import type { Metadata } from 'next'

import { HowItWorksPage } from '@/components/dashboard/HowItWorks'

export const metadata: Metadata = {
  title: { absolute: 'How selling works — The Art Room' },
  robots: { index: false, follow: false },
}

const HowItWorks = () => <HowItWorksPage />

export default HowItWorks
