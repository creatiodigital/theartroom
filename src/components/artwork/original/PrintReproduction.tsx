'use client'

import { useId, type ComponentProps } from 'react'

import {
  ArtworkPrintDetails,
  purchasePrice,
} from '@/components/artwork/detail/ArtworkAvailabilityCard'
import { PrintExtras } from '@/components/artwork/detail/PrintExtras'
import { usePrintWizard } from '@/components/artwork/detail/usePrintWizard'
import { Button } from '@/components/ui/Button'

import styles from './Original.module.scss'

/**
 * The print of a work whose original is for sale (board Main): under the original and quieter, and
 * it says what it is. The same price, sizes and configurator as any other print.
 */
export function PrintReproduction({
  artworkSlug,
  ...sale
}: { artworkSlug: string } & ComponentProps<typeof ArtworkPrintDetails>) {
  const headingId = useId()
  const openWizard = usePrintWizard(artworkSlug)
  const soldOut = sale.minPriceCents === null
  return (
    <section aria-labelledby={headingId} className={styles.print}>
      <div className={styles.offerHead}>
        <h2 id={headingId} className={styles.caps}>
          Print · reproduction
        </h2>
        <span className={styles.printPrice}>{soldOut ? 'Sold out' : purchasePrice(sale)}</span>
      </div>
      <p className={styles.small}>
        {sale.editionType === 'limited'
          ? 'A numbered fine-art print of this work, in a limited edition.'
          : 'A fine-art print of this work, made to order in the size, paper and frame you choose.'}{' '}
        <strong>Not the original.</strong>
      </p>
      {!soldOut && (
        <Button
          variant="secondary"
          label="Order a print"
          className={styles.outlined}
          onClick={openWizard}
        />
      )}
      <ArtworkPrintDetails {...sale} />
    </section>
  )
}

/**
 * The print's answers (box, production, shipping, returns) and Take a peek, under a heading that says
 * whose they are: an original ships and comes back by its own rules.
 */
export function AboutThePrint(props: ComponentProps<typeof PrintExtras>) {
  const headingId = useId()
  if (props.print.minPriceCents === null) return null
  return (
    <section aria-labelledby={headingId} className={styles.aboutPrint}>
      <h2 id={headingId} className={styles.caps}>
        About the print
      </h2>
      <PrintExtras {...props} />
    </section>
  )
}
