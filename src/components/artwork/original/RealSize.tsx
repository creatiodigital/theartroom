'use client'

import { useId, useState } from 'react'
import c from 'classnames'

import { Button } from '@/components/ui/Button'
import { UnitsSwitch } from '@/components/ui/UnitsSwitch'
import { formatObjectSize } from '@/lib/units/format'
import { useUnits } from '@/lib/units/UnitsProvider'
import type { PieceSize } from '@/lib/uniqueSales/publicOriginal'

import { MeasuredDrawing } from './MeasuredDrawing'
import { PieceIn3DView } from './PieceIn3DView'
import type { PieceIn3D } from './pieceIn3D'
import styles from './RealSize.module.scss'

const VIEWS = [
  { id: 'drawing', label: 'Drawing' },
  { id: '3d', label: 'In 3D, real size' },
] as const

/**
 * Real size (board Main): the piece measured, drawn to scale, or in 3D beside a person. The 3D starts
 * only once it's picked.
 */
export function RealSize({
  size,
  framed,
  imageUrl,
  piece,
}: {
  size: PieceSize
  framed: PieceSize | null
  /** The picture itself; null for an Object. */
  imageUrl: string | null
  piece: PieceIn3D | null
}) {
  const headingId = useId()
  const { unit } = useUnits()
  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('drawing')
  const { heightCm, widthCm } = size
  if (!heightCm || !widthCm) return null

  return (
    <section aria-labelledby={headingId} className={styles.realSize}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          Real size
        </h2>
        <div className={styles.controls}>
          {piece && (
            <div role="group" aria-label="View" className={styles.segments}>
              {VIEWS.map(({ id, label }) => (
                <Button
                  key={id}
                  variant="bare"
                  aria-pressed={view === id}
                  className={c(styles.segment, view === id && styles.segmentOn)}
                  onClick={() => setView(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          <UnitsSwitch />
        </div>
      </div>
      {piece && view === '3d' ? (
        <>
          <div className={styles.stage}>
            <PieceIn3DView piece={piece} inRoom />
          </div>
          <p className={styles.caption}>
            The piece at its real size, beside a person {formatObjectSize({ heightCm: 170 }, unit)}{' '}
            tall.{framed && ' The frame is drawn to its size: see the photos for its real color.'}
          </p>
        </>
      ) : (
        <>
          <MeasuredDrawing
            size={{ ...size, heightCm, widthCm }}
            framed={framed}
            imageUrl={imageUrl}
          />
          <p className={styles.caption}>
            {framed
              ? 'Drawn to scale. With its frame above and on the left, the work itself below and on the right.'
              : 'Drawn to scale.'}
          </p>
        </>
      )}
    </section>
  )
}
