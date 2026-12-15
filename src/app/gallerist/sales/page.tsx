import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { GalleristOriginals } from '@/components/gallerist/GalleristOriginals'
import { GalleristSales } from '@/components/gallerist/GalleristSales'
import { getGalleristView } from '@/lib/gallerists/actor'
import { loadCutLedger } from '@/lib/galleristCut/ledger'
import { madridToday, toSaleRow } from '@/lib/galleristCut/salesView'
import { listGalleristOriginalSales } from '@/lib/uniqueSales/galleristSale'

export const metadata: Metadata = { title: 'Sales', robots: { index: false } }

/**
 * Gallerist › Sales (docs/gallerist-cut GC5): the signed-in gallerist's own cuts only (or, for an
 * admin viewing as one, theirs), read on the server. Rows carry no buyer; of prints, no sale price or artist’s
 * earnings.
 */
export default async function GalleristSalesPage() {
  const view = await getGalleristView()
  if (!view) redirect('/dashboard')
  // Their cut is off: no Sales page (docs/gallerist-cut, the cut switch).
  if (!view.gallerist.galleristCutEnabled) redirect('/gallerist')
  const [entries, originals] = await Promise.all([
    loadCutLedger(view.gallerist.id),
    listGalleristOriginalSales(view.gallerist.id),
  ])
  return (
    <GalleristSales
      rows={entries.map(toSaleRow)}
      today={madridToday()}
      ownStudioSales={view.gallerist.userType === 'artist'}
      originals={<GalleristOriginals rows={originals} />}
    />
  )
}
