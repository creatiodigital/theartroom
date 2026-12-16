'use client'

import Image from 'next/image'
import { useState } from 'react'

import { Panel } from '@/components/admin/ui/Panel'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { isSafeImageSrc } from '@/lib/imageSafety'
import type { GalleristOriginalRow } from '@/lib/uniqueSales/galleristSale'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import styles from '@/components/dashboard/OriginalSales/OriginalSales.module.scss'
import { saleHref, STAGE_TONE } from '@/components/dashboard/OriginalSales/OriginalSalesList'

import { openAs } from './openAs'

/**
 * Gallerist › Sales, her artists' originals while we sell them (docs/unique-sales UQ21): what the
 * artist has to do next, her cut once fixed, and their sale's page in their studio, to answer or
 * pack for them. No buyer, no address: the rows don't have them.
 */
export function GalleristOriginals({ rows }: { rows: GalleristOriginalRow[] }) {
  const [opening, setOpening] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (rows.length === 0) return null

  const open = async (row: GalleristOriginalRow) => {
    setOpening(row.id)
    setError(null)
    if (!(await openAs(row.artistId, saleHref(row.id)))) {
      setOpening(null)
      setError(`${row.artistName}’s studio couldn’t be opened. Please try again.`)
    }
  }

  return (
    <Panel
      title="Originals in progress"
      subtitle="Your artists’ unique pieces we’re selling, and what they have to do next. Open one to answer or pack for them."
      flush
    >
      <ul className={styles.rows}>
        {rows.map((row) => {
          const image = row.imageUrl && isSafeImageSrc(row.imageUrl) ? row.imageUrl : null
          return (
            <li key={row.id} className={styles.row}>
              <span aria-hidden className={styles.thumb}>
                {image && (
                  <Image
                    src={image}
                    alt=""
                    fill
                    sizes="56px"
                    unoptimized
                    className={styles.image}
                  />
                )}
              </span>
              <span className={styles.text}>
                <span className={styles.name}>
                  {row.year ? (
                    <>
                      <cite>{row.title}</cite>, {row.year}
                    </>
                  ) : (
                    row.title
                  )}
                </span>
                <span className={styles.muted}>
                  {row.artistName} · {row.ref} ·{' '}
                  {row.cutCents === null
                    ? 'Your cut is fixed when the buyer pays'
                    : `Your cut ${formatDisplayPrice(row.cutCents)}`}
                </span>
                {row.waiting && <span className={styles.next}>{row.waiting}</span>}
              </span>
              <span className={styles.side}>
                <StatusPill
                  label={row.stageLabel}
                  tone={row.theirTurn ? 'amber' : STAGE_TONE[row.stage]}
                />
                <Button
                  variant="bare"
                  font="dashboard"
                  className={page.outline}
                  disabled={opening !== null}
                  onClick={() => void open(row)}
                >
                  {opening === row.id ? 'Opening…' : `Open as ${row.artistName}`}
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Panel>
  )
}
