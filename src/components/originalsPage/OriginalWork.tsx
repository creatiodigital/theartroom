'use client'

import { useId } from 'react'
import Link from 'next/link'

import { OriginalStatusMark } from '@/components/artwork/original'
import { CardButton } from '@/components/ui/OrderPrintButton'
import { ProtectedImage } from '@/components/ui/ProtectedImage/ProtectedImage'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { formatObjectSize } from '@/lib/units/format'
import { useUnits } from '@/lib/units/UnitsProvider'
import { isSoldOut, type OriginalCard } from '@/lib/uniqueSales/publicOriginal'

import styles from './originalsPage.module.scss'

/**
 * Its one button, always there. "Buy original" is a piece sold at its price; it opens its page, as
 * Order print does.
 */
const buttonLabel = ({ status, priceCents }: OriginalCard) => {
  if (isSoldOut(status)) return 'Sold out'
  return priceCents === null ? 'Inquire' : 'Buy original'
}

/**
 * An original on the Originals page: its picture, what it is, its status and price, and its button on
 * the right, as a print's card. Nothing about its print (owner, 2026-12-14: never mixed).
 */
export const OriginalWork = ({ card }: { card: OriginalCard }) => {
  const { unit } = useUnits()
  const titleId = useId()
  return (
    <article aria-labelledby={titleId} className={styles.card}>
      <Link href={card.href} className={styles.picture}>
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
            <Link href={card.href}>{card.title}</Link>
          </h3>
          <p className={styles.line}>{card.artistName}</p>
          <p className={styles.line}>
            {[card.medium, formatObjectSize(card.size, unit)].filter(Boolean).join(' · ')}
          </p>
          {/* Sold out: the button says it. */}
          {!isSoldOut(card.status) && (
            <div className={styles.state}>
              <OriginalStatusMark status={card.status} />
            </div>
          )}
          {card.priceCents !== null && (
            <p className={styles.price}>{formatDisplayPrice(card.priceCents)}</p>
          )}
        </div>
        <CardButton href={card.href} className={styles.button}>
          {buttonLabel(card)}
        </CardButton>
      </div>
    </article>
  )
}
