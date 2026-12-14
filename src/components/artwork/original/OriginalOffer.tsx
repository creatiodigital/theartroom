'use client'

import { useId } from 'react'
import { Info, MapPin } from '@phosphor-icons/react'
import c from 'classnames'

import { ArrowLink } from '@/components/ui/ArrowLink'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import type { InquiryAbout, OriginalStatus, PublicOriginal } from '@/lib/uniqueSales/publicOriginal'

import styles from './Original.module.scss'

const STATUS_LABEL: Record<OriginalStatus, string> = {
  available: 'Available',
  reserved: 'Reserved',
  sold: 'Sold',
}

/** A colored dot and the word. */
export const OriginalStatusMark = ({
  status,
  label = STATUS_LABEL[status],
}: {
  status: OriginalStatus
  label?: string
}) => (
  <span className={c(styles.status, styles[status])}>
    <span className={styles.dot} aria-hidden />
    {label}
  </span>
)

/**
 * The original, first under the year (docs/unique-sales UQ6, board Main): its status, its price when
 * one is shown, and Inquire to buy. Buy now arrives in phase 5, so nothing here speaks of it.
 */
export function OriginalOffer({
  original: { status, priceCents },
  onInquire,
}: {
  original: PublicOriginal
  onInquire: (about: InquiryAbout) => void
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.offer}>
      <div className={styles.offerHead}>
        <h2 id={headingId} className={styles.caps}>
          Original · unique work
        </h2>
        <OriginalStatusMark status={status} />
      </div>
      {priceCents !== null && <p className={styles.price}>{formatDisplayPrice(priceCents)}</p>}
      {status === 'available' && (
        <p className={styles.small}>
          {priceCents !== null
            ? 'Shipping, VAT and any import duties are added. We tell you each of them before you pay.'
            : 'Write to us and we’ll tell you the price, the shipping and any taxes.'}
        </p>
      )}
      {status === 'reserved' && (
        <p className={styles.small}>
          Reserved for another buyer. Inquire to join the waiting list.
        </p>
      )}
      {status === 'sold' ? (
        <Button
          variant="secondary"
          label="Ask about similar works"
          className={styles.outlined}
          onClick={() => onInquire('similar')}
        />
      ) : (
        <Button
          variant={status === 'available' ? 'primary' : 'secondary'}
          label="Inquire to buy"
          className={status === 'available' ? styles.filled : styles.outlined}
          onClick={() => onInquire('original')}
        />
      )}
    </section>
  )
}

/** How buying it works, where it ships from, and that nobody can come and see it. */
export function OriginalNotes({ original }: { original: PublicOriginal }) {
  const headingId = useId()
  const forSale = original.status !== 'sold'
  return (
    <div className={styles.notes}>
      {forSale && (
        <section aria-labelledby={headingId} className={styles.how}>
          <h2 id={headingId} className={styles.howTitle}>
            How buying this original works
          </h2>
          <ol className={styles.steps}>
            <li>You write to us. It’s a question, not a purchase or a reservation.</li>
            <li>
              We check with the artist, and agree on the price, shipping and delivery with you.
            </li>
            <li>You pay one final price, by bank transfer or a secure payment link.</li>
            <li>The artist packs the piece, and it ships to you insured.</li>
          </ol>
          <ArrowLink href="/how-to-buy" size="small">
            How to buy an original
          </ArrowLink>
        </section>
      )}
      {forSale && original.shipsFrom && (
        <p className={styles.note}>
          <MapPin size={18} weight="light" aria-hidden className={styles.noteIcon} />
          <span>
            <strong>Ships from {original.shipsFrom}</strong>, from the artist, not from the gallery.
          </span>
        </p>
      )}
      <p className={styles.note}>
        <Info size={18} weight="light" aria-hidden className={styles.noteIcon} />
        <span>
          The Art Room is an <strong>online gallery</strong>. There is no physical space, and works
          are not available for viewing in person.
          {forSale && ' Please contact us with any questions before you buy.'}
        </span>
      </p>
    </div>
  )
}
