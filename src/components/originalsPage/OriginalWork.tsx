'use client'

import { useId } from 'react'
import Link from 'next/link'

import { OriginalStatusMark } from '@/components/artwork/original'
import { ArrowLink } from '@/components/ui/ArrowLink'
import { Button } from '@/components/ui/Button'
import { ProtectedImage } from '@/components/ui/ProtectedImage/ProtectedImage'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { formatObjectSize } from '@/lib/units/format'
import { useUnits } from '@/lib/units/UnitsProvider'
import type { OriginalCard } from '@/lib/uniqueSales/publicOriginal'

import styles from './originalsPage.module.scss'

/** An original on the Originals page: its picture, what it is, its status, and its price or how to ask. */
export const OriginalWork = ({ card }: { card: OriginalCard }) => {
  const { unit } = useUnits()
  const titleId = useId()
  const href = `/artworks/${card.slug}`
  const sold = card.status === 'sold'
  const soldOut = card.status === 'sold_out'
  const print = card.hasPrint && (sold || soldOut ? 'Prints available' : 'Also as a print')
  const inquireOnly =
    card.status === 'unavailable' || (card.status === 'available' && card.priceCents === null)
  return (
    <article aria-labelledby={titleId} className={styles.card}>
      <Link href={href} className={styles.picture}>
        {card.imageUrl && (
          <ProtectedImage
            src={card.imageUrl}
            alt={card.title}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className={styles.image}
          />
        )}
      </Link>
      <div className={styles.caption}>
        <div className={styles.text}>
          <h3 id={titleId} className={styles.title}>
            <Link href={href}>{card.title}</Link>
          </h3>
          <p className={styles.line}>{card.artistName}</p>
          <p className={styles.line}>
            {[card.medium, formatObjectSize(card.size, unit)].filter(Boolean).join(' · ')}
          </p>
          {(!soldOut || print) && (
            <div className={styles.states}>
              {/* The button says it. */}
              {!soldOut && (
                <OriginalStatusMark
                  status={card.status}
                  label={sold ? 'Original sold' : undefined}
                />
              )}
              {print && <span className={styles.line}>{print}</span>}
            </div>
          )}
          {card.priceCents !== null && (
            <p className={styles.price}>{formatDisplayPrice(card.priceCents)}</p>
          )}
          {inquireOnly && (
            <ArrowLink href={href} size="small" className={styles.inquire}>
              Inquire to buy
            </ArrowLink>
          )}
        </div>
        {soldOut && (
          <Button
            variant="secondary"
            size="regularSquared"
            href={href}
            label="Sold out"
            className={styles.soldOut}
          />
        )}
      </div>
    </article>
  )
}
