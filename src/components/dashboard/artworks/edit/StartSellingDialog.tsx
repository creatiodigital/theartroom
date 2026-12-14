'use client'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { PRICE_CHECK_THRESHOLD_EUR, euroAmount } from '@/lib/artwork/onSale'
import { formatDimensions } from '@/lib/units/format'
import { useStudioUnits } from '@/lib/units/useStudioUnits'

import styles from './StartSellingDialog.module.scss'

export type StartSellingEdition =
  | { kind: 'open'; priceEuros: number }
  | {
      kind: 'limited'
      name: string
      widthCm: number
      heightCm: number
      copies: number
      priceEuros: number
    }

/**
 * docs/price-lock P2, "No surprises when the work goes on sale": the artist's Ready to sell (open)
 * and a size's Ready to sell (limited) ask first, with what is about to become final. Gallerists
 * and admins keep today's confirm. From PRICE_CHECK_THRESHOLD_EUR a print, an amber line asks to
 * check the zeros. Focus starts on Go back.
 */
export function StartSellingDialog({
  title,
  edition,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string
  edition: StartSellingEdition
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { unit } = useStudioUnits()
  const work = `“${title.trim() || 'this artwork'}”`
  const amount = `€${euroAmount(edition.priceEuros)}`

  return (
    <AdminConfirmModal
      title="Check before you start selling"
      message={
        edition.kind === 'open' ? (
          <>
            <p className={styles.line}>
              <strong>Open edition</strong> · You&apos;ll earn {amount} for every print of {work}
            </p>
            <p className={styles.note}>
              Once it&apos;s on sale, only The Art Room can change the price or switch between open
              and limited.
            </p>
          </>
        ) : (
          <>
            <p className={styles.line}>
              <strong>Limited edition</strong>
            </p>
            <p className={styles.line}>
              {edition.name.trim() || 'This size'} (
              {formatDimensions(edition.widthCm, edition.heightCm, unit)}) · {edition.copies}{' '}
              {edition.copies === 1 ? 'copy' : 'copies'} · {amount} per print
            </p>
            <p className={styles.note}>
              Once this size is on sale, its size, copies and price are final. They can&apos;t be
              changed.
            </p>
          </>
        )
      }
      warning={
        edition.priceEuros >= PRICE_CHECK_THRESHOLD_EUR
          ? 'That’s a high price per print. Please check the number of zeros.'
          : undefined
      }
      cancelLabel="Go back"
      confirmLabel="Start selling"
      busyLabel="Working…"
      busy={busy}
      focusCancel
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
