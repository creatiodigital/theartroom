'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import { DownloadSimple, LockSimple, Receipt } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { StatCard } from '@/components/admin/ui/StatCard'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import sales from '@/components/dashboard/Sales/Sales.module.scss'

import { editionNumbersText, formatDay, formatTotals } from '@/lib/artistSales/salesView'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { monthStates } from '@/lib/galleristCut/monthStates'
import {
  galleristSalesCsvFilename,
  galleristSalesToCsv,
  ofArtistsLabel,
  refundText,
  rowsInYear,
  rowsOfArtist,
  saleArtistCount,
  saleArtists,
  saleCount,
  saleTotals,
  saleYears,
  salesByMonth,
  soldCount,
  toBePaid,
  type GalleristSaleRow,
  type SaleCarry,
  type SalesYear,
  type YearMonth,
} from '@/lib/galleristCut/salesView'
import { soldLabel } from '@/lib/galleristCut/soldCount'
import { isSafeImageSrc } from '@/lib/imageSafety'
import { formatMoneyCents } from '@/lib/money'

import styles from './GalleristSales.module.scss'

const SUB =
  'Every print and every original of your artists that we sell, with your cut of the gallery commission. A print appears here once its order is Done: delivered and the artist paid, 14 days later. An original appears once the buyer can no longer return it and your artist has sent us their invoice. We pay you each month for the month before.'
const SUB_PHONE =
  'Every print and original of your artists, once the sale is final. Paid to you monthly.'

/** The edition, as the desktop column draws it (two lines) or the phone card (one). */
function Edition({ row, inline }: { row: GalleristSaleRow; inline?: boolean }) {
  if (row.edition.kind === 'original') return <span className={sales.open}>One of one</span>
  if (row.edition.kind === 'open') return <span className={sales.open}>Open edition</span>
  const { numbers, editionSize, variantName } = row.edition
  const number = (
    <span className={sales.number}>
      No. {editionNumbersText(numbers)} of {editionSize}
    </span>
  )
  if (inline) return <span className={sales.editionInline}>{number}</span>
  return (
    <>
      {number}
      <span className={sales.muted}>Limited edition · {variantName}</span>
    </>
  )
}

/**
 * An original's whole split, open to its gallerist (docs/unique-sales, owner 2026-12-13):
 * "Original · €1,800.00 · commission 45% (€810.00) · artist earns €990.00".
 */
const whatSold = (row: GalleristSaleRow): string =>
  row.split
    ? [
        'Original',
        formatMoneyCents(row.split.priceCents, row.currency),
        `commission ${formatCutPct(row.split.commissionPct)} (${formatMoneyCents(row.split.commissionCents, row.currency)})`,
        `artist earns ${formatMoneyCents(row.split.artistCents, row.currency)}`,
      ].join(' · ')
    : 'Print'

/** "Carried from November −€12.00" (Q-GC4): the month's first row, red when negative. */
function CarryRow({ carry }: { carry: SaleCarry }) {
  return (
    <li className={styles.row}>
      <span className={styles.date} />
      <span className={styles.work}>
        <span aria-hidden className={styles.carrySpacer} />
        <span className={styles.title}>{carry.label}</span>
      </span>
      <span className={styles.artist} />
      <span className={styles.edition} />
      <span className={styles.cut} />
      <span className={c(styles.earned, carry.cents < 0 && styles.negative)}>
        {formatMoneyCents(carry.cents, carry.currency)}
      </span>
    </li>
  )
}

function SaleRow({ row, paymentMonth }: { row: GalleristSaleRow; paymentMonth: YearMonth }) {
  const image =
    row.artworkImageUrl && isSafeImageSrc(row.artworkImageUrl) ? row.artworkImageUrl : null
  const refund = row.kind === 'refund'
  const refunded = refund ? refundText(row, paymentMonth) : ''
  const delivered = formatDay(row.deliveredAt)
  return (
    <li className={styles.row}>
      <span className={styles.date}>{delivered}</span>
      <span className={styles.work}>
        <span aria-hidden className={sales.thumb}>
          {image && (
            <Image
              src={image}
              alt=""
              fill
              sizes="56px"
              // Already-optimized .webp on R2/CDN, as the studio's Sales rows.
              unoptimized
              className={sales.thumbImage}
            />
          )}
        </span>
        <span className={sales.workText}>
          <span className={styles.title}>{row.artworkTitle}</span>
          <span className={c(sales.muted, styles.desktopOnly)}>
            {refund ? `${whatSold(row)} · ${refunded}` : whatSold(row)}
          </span>
          <span className={c(sales.muted, styles.phoneOnly)}>
            {row.artistName} · {refund ? refunded : `delivered ${delivered}`}
          </span>
          {row.split ? (
            <span className={c(sales.muted, styles.phoneOnly)}>{whatSold(row)}</span>
          ) : (
            <span className={styles.phoneOnly}>
              <Edition row={row} inline />
            </span>
          )}
        </span>
      </span>
      <span className={styles.artist}>{row.artistName}</span>
      <span className={styles.edition}>
        <Edition row={row} />
      </span>
      <span className={styles.cut}>{formatCutPct(row.cutPct)}</span>
      <span className={c(styles.earned, refund && styles.negative)}>
        {formatMoneyCents(row.cents, row.currency)}
      </span>
    </li>
  )
}

type Props = {
  rows: GalleristSaleRow[]
  /** This month in the gallery's time zone (the server's clock). */
  today: YearMonth
  /** The gallerist is an artist too: the link to their own studio's Sales. */
  ownStudioSales: boolean
  /** Her artists' originals while we sell them (docs/unique-sales UQ21), above what was sold. */
  originals?: ReactNode
}

/** /gallerist/sales (docs/gallerist-cut GC5; gallerist-sales.dc.html, gallerist-sales-phone.dc.html). */
export function GalleristSales({ rows, today, ownStudioSales, originals }: Props) {
  const [year, setYear] = useState<SalesYear>(today.year)
  const [artistId, setArtistId] = useState('all')

  const years = useMemo(() => saleYears(rows, today.year), [rows, today.year])
  const inYear = useMemo(() => rowsInYear(rows, year), [rows, year])
  const artists = useMemo(() => saleArtists(inYear), [inYear])
  // An artist chosen in another year with no row here: everyone.
  const artist = artists.some((a) => a.id === artistId) ? artistId : 'all'
  const shown = useMemo(() => rowsOfArtist(inYear, artist), [inYear, artist])
  // Statuses and carries come from all the rows, whatever the filters (Q-GC4).
  const states = useMemo(() => monthStates(rows, today), [rows, today])
  const months = useMemo(
    () => salesByMonth(shown, states, today, { year, filtered: artist !== 'all' }),
    [shown, states, today, year, artist],
  )
  const due = useMemo(() => toBePaid(states, today), [states, today])

  const yearName = year === 'all' ? 'all years' : String(year)
  const inYearText = year === 'all' ? ', all years' : ` in ${year}`
  // Q-GC5: what was refunded since isn't counted as sold.
  const yearSold = soldCount(inYear)
  const yearTotal = formatTotals(saleTotals(inYear))
  const shownTotal = formatTotals(saleTotals(shown))

  const handleCsv = () => {
    const blob = new Blob([galleristSalesToCsv(shown)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = galleristSalesCsvFilename(year)
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className={page.page}>
      <div className={styles.top}>
        <div className={styles.head}>
          <AdminPageHeader
            title="Sales"
            description={
              <>
                <span className={styles.desktopOnly}>{SUB}</span>
                <span className={styles.phoneOnly}>{SUB_PHONE}</span>
              </>
            }
          />
        </div>

        <div className={styles.controls}>
          <AdminSelect
            label="Year"
            hideLabel
            value={String(year)}
            onChange={(v) => setYear(v === 'all' ? 'all' : Number(v))}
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
              <span className={sales.desktopOnly}>Download </span>CSV
            </span>
          </Button>
        </div>

        {/* Phones: two cards, what sold under what was earned (gallerist-sales-phone.dc.html). */}
        <div className={styles.cards}>
          <div className={styles.desktopOnly}>
            <StatCard
              label={`${yearSold.originals === 0 ? 'Prints sold' : 'Sold'}${inYearText}`}
              value={yearSold.prints + yearSold.originals}
              hint={
                yearSold.originals === 0
                  ? ofArtistsLabel(saleArtistCount(inYear))
                  : `${soldLabel(yearSold)}, ${ofArtistsLabel(saleArtistCount(inYear))}`
              }
            />
          </div>
          <StatCard
            label={`You earned${inYearText}`}
            value={yearTotal}
            hint={
              <>
                <span className={styles.desktopOnly}>Your cut, before tax</span>
                <span className={styles.phoneOnly}>{soldLabel(yearSold)}</span>
              </>
            }
            size="money"
          />
          <StatCard
            label="To be paid"
            value={formatTotals(due.totals)}
            hint={
              <>
                <span className={styles.desktopOnly}>{due.caption}</span>
                <span className={styles.phoneOnly}>{due.short}</span>
              </>
            }
            size="money"
          />
        </div>
      </div>

      {originals}

      {rows.length === 0 || months.length === 0 ? (
        <section aria-label="Sales" className={c(sales.panel, sales.empty)}>
          <span aria-hidden className={sales.emptyIcon}>
            <Receipt size={22} weight="light" />
          </span>
          <h2 className={sales.emptyTitle}>
            {rows.length === 0 ? 'Nothing sold yet' : `Nothing sold in ${yearName}`}
          </h2>
          <p className={sales.emptyText}>
            {rows.length === 0
              ? 'When a print or an original of one of your artists is sold, delivered and final, it appears here with your cut.'
              : 'Choose another year to see your other sales.'}
          </p>
        </section>
      ) : (
        <section aria-label={`Sales, ${yearName}`} className={styles.panel}>
          <div className={styles.filters}>
            <div className={styles.artistFilter}>
              {/* Phones show the field's name above it (gallerist-sales-phone.dc.html). */}
              <span aria-hidden className={c(styles.filterLabel, styles.phoneOnly)}>
                Artist
              </span>
              <AdminSelect label="Artist" hideLabel value={artist} onChange={setArtistId}>
                <option value="all">All artists</option>
                {artists.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </AdminSelect>
            </div>
            <span className={styles.count}>{soldLabel(saleCount(shown))}</span>
          </div>
          <div className={styles.scroller}>
            <div className={styles.table}>
              <div aria-hidden className={styles.columns}>
                <span>Delivered</span>
                <span>Artwork</span>
                <span>Artist</span>
                <span>Edition</span>
                <span className={styles.end}>Your cut</span>
                <span className={styles.end}>You earned</span>
              </div>
              {months.map((month) => (
                <div key={month.key} className={styles.month}>
                  <div className={styles.monthHead}>
                    <div className={styles.monthText}>
                      <h2 className={sales.monthTitle}>{month.label}</h2>
                      <span className={sales.monthSummary}>
                        <span className={styles.desktopOnly}> · </span>
                        {soldLabel(saleCount(month.rows))} · {formatTotals(month.totals)}
                      </span>
                    </div>
                    {month.status.tag ? (
                      <StatusPill
                        label={month.status.text}
                        tone={month.status.tag === 'paid' ? 'green' : 'gray'}
                        shape="tag"
                      />
                    ) : (
                      <span className={sales.monthSummary}>{month.status.text}</span>
                    )}
                  </div>
                  <ul className={styles.rows}>
                    {month.carries.map((carry) => (
                      <CarryRow key={carry.key} carry={carry} />
                    ))}
                    {month.rows.map((row) => (
                      <SaleRow key={row.key} row={row} paymentMonth={month.paymentMonth} />
                    ))}
                  </ul>
                </div>
              ))}
              <div className={styles.total}>
                <span className={styles.totalLabel}>
                  {year === 'all' ? 'Total, all years' : `Total in ${year}`}
                  {artist !== 'all' && (
                    <span className={sales.totalCount}>
                      {' '}
                      · {artists.find((a) => a.id === artist)?.name}
                    </span>
                  )}
                </span>
                <span className={styles.totalAmount}>{shownTotal}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className={styles.notes}>
        <p className={sales.note}>
          <LockSimple size={16} weight="light" aria-hidden className={sales.noteIcon} />
          <span>
            <span className={styles.desktopOnly}>
              Only completed sales are listed. Buyers stay anonymous, so no names or addresses are
              shown. For prints, the sale price and the artist’s earnings aren’t shown either.
            </span>
            <span className={styles.phoneOnly}>
              Buyers stay anonymous. For prints, sale prices and artists’ earnings aren’t shown.
            </span>
          </span>
        </p>
        {ownStudioSales && (
          <p className={c(sales.note, styles.studioNote)}>
            Your own artworks’ sales are in{' '}
            <Link href="/dashboard/sales" className={sales.noteLink}>
              My artist studio › Sales
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  )
}
