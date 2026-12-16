'use client'

import c from 'classnames'
import Link from 'next/link'

import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { SearchField } from '@/components/admin/ui/SearchField'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { shortDay } from '@/lib/gallerists/stageLine'
import { PHASE_LABELS, PHASE_TONES } from '@/lib/uniqueSales/sale'
import { salePath, SOURCE_LABELS, type SaleRow } from '@/lib/uniqueSales/saleView'

import styles from './UniquePieces.module.scss'

const matches = (sale: SaleRow, query: string) =>
  [sale.ref, sale.buyerName, sale.buyerEmail, sale.artist, sale.title].some((text) =>
    text.toLowerCase().includes(query),
  )

/** The sales of one tab, or of a search. Totals are before VAT: it's in none until it's settled. */
export function SalesTable({
  sales,
  label,
  query,
  onQuery,
}: {
  sales: SaleRow[]
  label: string
  query: string
  onQuery: (query: string) => void
}) {
  const asked = query.trim().toLowerCase()
  const shown = asked ? sales.filter((sale) => matches(sale, asked)) : sales
  return (
    <ListPanel
      label={asked ? 'Sales found' : `Sales, ${label}`}
      toolbar={
        <SearchField
          label="Search sales"
          placeholder="Search reference, buyer, artist or artwork"
          value={query}
          onChange={onQuery}
        />
      }
      count={`${shown.length} ${shown.length === 1 ? 'sale' : 'sales'}`}
    >
      {shown.length === 0 ? (
        <EmptyState
          title={asked ? 'No sale matches this search' : 'No sales here'}
          text={
            asked
              ? 'Try a reference, a name or an email.'
              : 'A sale appears here when it reaches this stage.'
          }
        />
      ) : (
        <DataTable className={c(styles.table, styles.sales)}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Sale</th>
              <th scope="col">Buyer</th>
              <th scope="col">Status</th>
              <th scope="col" className={styles.number}>
                Total, before VAT
              </th>
              <th scope="col">Next step</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((sale) => (
              <tr key={sale.id} className={styles.row}>
                <td className={styles.sent}>{shortDay(sale.createdAt)}</td>
                <td className={styles.artwork}>
                  <Link href={salePath(sale.id)} className={styles.ref}>
                    {sale.ref}
                  </Link>
                  <span className={styles.saleTitle}>
                    <strong>{sale.title}</strong> · {sale.artist}
                  </span>
                  <span className={styles.second}>
                    {[SOURCE_LABELS[sale.source], sale.route].filter(Boolean).join(' · ')}
                  </span>
                </td>
                <td className={styles.artist}>
                  {sale.buyerName}
                  <span className={styles.second}>{sale.buyerEmail}</span>
                </td>
                <td className={styles.status}>
                  <StatusPill label={PHASE_LABELS[sale.phase]} tone={PHASE_TONES[sale.phase]} />
                  {sale.detail && <span className={styles.second}>{sale.detail}</span>}
                </td>
                <td className={styles.number}>{formatDisplayPrice(sale.totalCents)}</td>
                <td className={styles.todo}>{sale.next}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </ListPanel>
  )
}
