import type { Metadata } from 'next'

import { HowItWorksPage } from '@/components/dashboard/HowItWorks'

export const metadata: Metadata = {
  title: { absolute: 'How it works — The Art Room' },
  robots: { index: false, follow: false },
}

const HowItWorks = () => <HowItWorksPage />

export default HowItWorks
