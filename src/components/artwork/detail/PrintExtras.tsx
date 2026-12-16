'use client'

import { TakeAPeek } from '@/components/ui/TakeAPeek'

import type { ArtworkCommerce } from './ArtworkDetailBody'
import { PrintAnswers } from './PrintAnswers'
import { usePrintWizard } from './usePrintWizard'
import styles from './ArtworkDetail.module.scss'

/**
 * At the bottom of the info column, above Share (owner, 2026-11-27: "move the accordions to the
 * bottom", "move the take a peek before the share buttons"); only while there is a print to order.
 * What's in the box, time, shipping, returns (docs/take-a-peek T7), then what arrives at your door
 * (P2), whose window orders this work.
 */
export function PrintExtras({
  print,
  slug,
  title,
  surface,
}: {
  print: ArtworkCommerce
  slug: string
  title: string
  surface: 'page' | 'room'
}) {
  const openWizard = usePrintWizard(slug)
  if (print.minPriceCents === null) return null
  return (
    <>
      <PrintAnswers editionType={print.editionType} />
      <div className={styles.peek}>
        <TakeAPeek
          size="inline"
          placement={surface === 'room' ? 'room' : 'artwork'}
          order={{ title, onOrder: openWizard }}
        />
      </div>
    </>
  )
}
