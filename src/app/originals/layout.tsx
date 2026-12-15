import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { originalsOnSale } from '@/lib/settings'

/**
 * No Originals page until originals are on sale to buyers (docs/unique-sales UQ16). Asked here, not
 * in the page: the page's loading screen starts the answer first, and a visitor would get a 404 page
 * sent as a 200.
 */
export default async function OriginalsLayout({ children }: { children: ReactNode }) {
  if (!(await originalsOnSale())) notFound()
  return children
}
