'use client'

import { useId } from 'react'

import { UnitsSwitch } from '@/components/ui/UnitsSwitch'
import type { PieceSize } from '@/lib/uniqueSales/publicOriginal'

import { MeasuredDrawing } from './MeasuredDrawing'
import styles from './RealSize.module.scss'

/**
 * Real size (board Main): the piece measured, drawn to scale. Nothing in 3D (owner, 2026-12-14: the
 * artist's own photos show it).
 */
export function RealSize({
  size,
  imageUrl,
}: {
  size: PieceSize
  /** The picture itself; null for an Object. */
  imageUrl: string | null
}) {
  const headingId = useId()
  const { heightCm, widthCm } = size
  if (!heightCm || !widthCm) return null

  return (
    <section aria-labelledby={headingId} className={styles.realSize}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          Real size
        </h2>
        <UnitsSwitch />
      </div>
      <MeasuredDrawing size={{ ...size, heightCm, widthCm }} imageUrl={imageUrl} />
      <p className={styles.caption}>Drawn to scale.</p>
    </section>
  )
}
