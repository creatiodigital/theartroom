'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { DownloadSimple, LockSimple, Receipt } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { StatCard } from '@/components/admin/ui/StatCard'
import { Button } from '@/components/ui/Button'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

import { getMySales } from '@/app/dashboard/sales/actions'
import type { ArtistSaleRow } from '@/lib/artistSales/listArtistSales'
import {
  editionNumbersText,
  formatDay,
  formatTotals,
  paidLabel,
  printCount,
  printsLabel,
  rowsInYear,
  salesByMonth,
  salesCsvFilename,
  salesToCsv,
  salesYears,
  totalsByCurrency,
  type SalesYear,
} from '@/lib/artistSales/salesView'
import { isSafeImageSrc } from '@/lib/imageSafety'
import { formatMoneyCents } from '@/lib/money'

import styles from './Sales.module.scss'

export const HOW_IT_WORKS_HREF = '/dashboard/how-it-works'

const SUB =
  "Every print of your work bought in our shop. Each sale appears here on its own once the print has been delivered and you've been paid, 14 days later."

/** The edition, as the desktop column draws it (two lines) or the phone card (one). */
function Edition({ row, inline }: { row: ArtistSaleRow; inline?: boolean }) {
  if (row.edition.kind === 'open') return <span className={styles.open}>Open edition</span>
  const { numbers, editionSize, variantName } = row.edition
  const number = (
    <span className={styles.number}>
      No. {editionNumbersText(numbers)} of {editionSize}
    </span>
  )
  if (inline) {
    return (
      <span className={styles.editionInline}>
        {number} · {variantName}
      </span>
    )
  }
  return (
    <>
      {number}
      <span className={styles.muted}>Limited edition · {variantName}</span>
    </>
  )
}

function SaleRow({ row }: { row: ArtistSaleRow }) {
  const image =
    row.artworkImageUrl && isSafeImageSrc(row.artworkImageUrl) ? row.artworkImageUrl : null
  const delivered = formatDay(row.deliveredAt)
  return (
    <li className={styles.row}>
      <span className={styles.date}>{delivered}</span>
      <span className={styles.work}>
        <span aria-hidden className={styles.thumb}>
          {image && (
            <Image
              src={image}
              alt=""
              fill
              sizes="56px"
              // Already-optimized .webp on R2/CDN, as Home's rows (AR-125).
              unoptimized
              className={styles.thumbImage}
            />
          )}
        </span>
        <span className={styles.workText}>
          <Link
            href={`/dashboard/artworks/${row.artworkId}/edit`}
            prefetch={false}
            className={styles.title}
          >
            {row.artworkTitle}
          </Link>
          <span className={styles.muted}>
            Print<span className={styles.phoneOnly}> · delivered {delivered}</span>
          </span>
          <span className={styles.phoneOnly}>
            <Edition row={row} inline />
          </span>
        </span>
      </span>
      <span className={styles.edition}>
        <Edition row={row} />
      </span>
      <span className={styles.earned}>{formatMoneyCents(row.earnedCents, row.currency)}</span>
      <span className={styles.paid}>{paidLabel(row)}</span>
    </li>
  )
}

/** /dashboard/sales (docs/artist-sales/README.md, S1; designs/sales-desktop + sales-phone). */
export const SalesPage = ({ originals }: { originals?: ReactNode }) => {
  const [rows, setRows] = useState<ArtistSaleRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState<SalesYear>(currentYear)

  useEffect(() => {
    let canceled = false
    getMySales().then((res) => {
      if (canceled) return
      if (res.ok) setRows(res.rows)
      else setError(res.error)
    })
    return () => {
      canceled = true
    }
  }, [])

  const years = useMemo(() => salesYears(rows ?? [], currentYear), [rows, currentYear])
  const shown = useMemo(() => rowsInYear(rows ?? [], year), [rows, year])
  const months = useMemo(() => salesByMonth(shown), [shown])

  const loaded = rows !== null
  const yearName = year === 'all' ? 'all years' : String(year)
  const inYear = year === 'all' ? ', all years' : ` in ${year}`
  const shownCount = printCount(shown)
  const shownTotal = formatTotals(totalsByCurrency(shown))
  const allCount = printCount(rows ?? [])

  const handleCsv = () => {
    const blob = new Blob([salesToCsv(shown)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = salesCsvFilename(year)
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className={page.page}>
      {/* One grid: the controls sit right of the title from 900px and under the cards below it
          (sales-phone.dc.html). */}
      <div className={styles.top}>
        <div className={styles.head}>
          <AdminPageHeader title="Print sales" description={SUB} />
        </div>

        <div className={styles.controls}>
          <AdminSelect
            label="Year"
            hideLabel
            value={String(year)}
            onChange={(v) => setYear(v === 'all' ? 'all' : Number(v))}
            disabled={!loaded}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="all">All years</option>
          </AdminSelect>
          <Button
            variant="bare"
            font="dashboard"
            className={page.outline}
            onClick={handleCsv}
            disabled={shown.length === 0}
            aria-label="Download CSV"
          >
            <DownloadSimple size={16} weight="light" aria-hidden />
            <span>
              <span className={styles.desktopOnly}>Download </span>CSV
            </span>
          </Button>
        </div>

        <div className={styles.cards}>
          <StatCard label={`Prints sold${inYear}`} value={loaded ? shownCount : null} />
          <StatCard label={`You earned${inYear}`} value={loaded ? shownTotal : null} size="money" />
          <StatCard
            label="Since you joined"
            value={loaded ? formatTotals(totalsByCurrency(rows ?? [])) : null}
            hint={loaded ? (allCount ? printsLabel(allCount) : 'No prints yet') : undefined}
            size="money"
          />
        </div>
      </div>

      {originals}

      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : rows === null ? (
        <p className={page.status}>Loading…</p>
      ) : rows.length === 0 || shown.length === 0 ? (
        <section aria-label="Sales" className={c(styles.panel, styles.empty)}>
          <span aria-hidden className={styles.emptyIcon}>
            <Receipt size={22} weight="light" />
          </span>
          <h2 className={styles.emptyTitle}>
            {rows.length === 0 ? 'No prints sold yet' : `No prints sold in ${yearName}`}
          </h2>
          <p className={styles.emptyText}>
            {rows.length === 0
              ? 'When a print of your work reaches its buyer, it will appear here with the date and what you earned.'
              : 'Choose another year to see your other sales.'}
          </p>
        </section>
      ) : (
        <section aria-label={`Sales, ${yearName}`} className={styles.panel}>
          <div className={styles.scroller}>
            <div className={styles.table}>
              <div aria-hidden className={styles.columns}>
                <span>Delivered</span>
                <span>Artwork</span>
                <span>Edition</span>
                <span className={styles.end}>You earned</span>
                <span className={styles.end}>Paid to you</span>
              </div>
              {months.map((month) => (
                <div key={month.key} className={styles.month}>
                  <div className={styles.monthHead}>
                    <h2 className={styles.monthTitle}>{month.label}</h2>
                    <span className={styles.monthSummary}>
                      {printsLabel(printCount(month.rows))} ·{' '}
                      {formatTotals(totalsByCurrency(month.rows))}
                    </span>
                  </div>
                  <ul className={styles.rows}>
                    {month.rows.map((row) => (
                      <SaleRow key={row.key} row={row} />
                    ))}
                  </ul>
                </div>
              ))}
              <div className={styles.total}>
                <span className={styles.totalLabel}>
                  {year === 'all' ? 'Total, all years' : `Total ${year}`}{' '}
                  <span className={styles.totalCount}>· {printsLabel(shownCount)}</span>
                </span>
                <span className={styles.totalAmount}>{shownTotal}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <p className={styles.note}>
        <LockSimple size={16} weight="light" aria-hidden className={styles.noteIcon} />
        <span>
          Only completed sales are listed. Buyers stay anonymous, so no names or addresses are
          shown.{' '}
          <Link href={HOW_IT_WORKS_HREF} className={styles.noteLink}>
            <span aria-hidden>→ </span>How sales and payments work
          </Link>
        </span>
      </p>
    </div>
  )
}
