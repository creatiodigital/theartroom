import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { GalleristHome } from '@/components/gallerist/GalleristPages'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristOverview } from '@/lib/gallerists/overview'
import { loadCutLedger } from '@/lib/galleristCut/ledger'
import { homeSales, madridToday, toSaleRow } from '@/lib/galleristCut/salesView'

export const metadata: Metadata = { title: 'Gallerist', robots: { index: false } }

export default async function GalleristHomePage() {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  const [overview, ledger] = await Promise.all([
    loadGalleristOverview(view.gallerist.id),
    loadCutLedger(view.gallerist.id),
  ])
  return (
    <GalleristHome
      overview={overview}
      firstName={view.gallerist.name}
      sales={homeSales(ledger.map(toSaleRow), madridToday().year)}
    />
  )
}
