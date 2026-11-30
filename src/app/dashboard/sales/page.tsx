import type { Metadata } from 'next'

import { SalesPage } from '@/components/dashboard/Sales'

export const metadata: Metadata = {
  title: { absolute: 'Print sales — The Art Room' },
  robots: { index: false, follow: false },
}

const Sales = () => <SalesPage />

export default Sales
