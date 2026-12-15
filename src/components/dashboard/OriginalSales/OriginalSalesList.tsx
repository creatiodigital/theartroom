import Image from 'next/image'
import Link from 'next/link'

import { Panel } from '@/components/admin/ui/Panel'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { isSafeImageSrc } from '@/lib/imageSafety'
import type { ArtistSaleRow, ArtistStage } from '@/lib/uniqueSales/artistSale'

import styles from './OriginalSales.module.scss'

/** How each stage looks: the artist's turn in amber, done in green. */
export const STAGE_TONE: Record<ArtistStage, 'amber' | 'info' | 'green' | 'gray'> = {
  confirm: 'amber',
  awaiting_payment: 'info',
  pack: 'amber',
  packed: 'info',
  ready_for_pickup: 'info',
  on_its_way: 'info',
  delivered: 'info',
  paid: 'green',
  canceled: 'gray',
}

export const saleHref = (id: string) => `/dashboard/sales/originals/${id}`

/** Studio › Sales › Originals (docs/unique-sales UQ21): each sale, its stage and what to do next. */
export function OriginalSalesList({ rows }: { rows: ArtistSaleRow[] }) {
  return (
    <Panel
      title="Originals"
      subtitle="Your unique pieces we’re selling, and what to do next."
      flush
    >
      <ul className={styles.rows}>
        {rows.map((row) => {
          const image = row.imageUrl && isSafeImageSrc(row.imageUrl) ? row.imageUrl : null
          const tone = row.theirTurn ? 'amber' : STAGE_TONE[row.stage]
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
                <Link href={saleHref(row.id)} className={styles.title}>
                  {row.year ? (
                    <>
                      <cite>{row.title}</cite>, {row.year}
                    </>
                  ) : (
                    row.title
                  )}
                </Link>
                <span className={styles.muted}>
                  {row.ref} · You receive {formatDisplayPrice(row.artistCents)}
                </span>
                {row.next && <span className={styles.next}>{row.next}</span>}
              </span>
              <StatusPill label={row.stageLabel} tone={tone} />
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
