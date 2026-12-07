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
  // Their cut is off: nothing about sales (docs/gallerist-cut, the cut switch).
  const seesSales = view.gallerist.galleristCutEnabled
  const [overview, ledger] = await Promise.all([
    loadGalleristOverview(view.gallerist.id),
    seesSales ? loadCutLedger(view.gallerist.id) : [],
  ])
  return (
    <GalleristHome
      overview={overview}
      firstName={view.gallerist.name}
      seesSales={seesSales}
      sales={homeSales(ledger.map(toSaleRow), madridToday().year)}
    />
  )
}
