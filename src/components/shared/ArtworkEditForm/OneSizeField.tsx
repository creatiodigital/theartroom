'use client'

import c from 'classnames'

import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { CustomSizeInputs } from '@/components/PrintWizard/CustomSizeInputs'
import type { PrintRestrictions } from '@/lib/print-providers'
import {
  TPS_SIZE_BOUNDS,
  getFixedPrintSize,
  smallestLongCm,
  withFixedLongCm,
  type ImageMeta,
  type PrintLongEdgeBounds,
} from '@/lib/print-providers/printspace'
import { useStudioUnits } from '@/lib/units/useStudioUnits'

import styles from './ArtworkEditForm.module.scss'

const SIZE_CUSTOM = { ...TPS_SIZE_BOUNDS, aspectLocked: true as const }

interface OneSizeFieldProps {
  imageMeta: ImageMeta
  longEdgeBounds: PrintLongEdgeBounds
  restrictions: PrintRestrictions | null
  onChange?: (next: PrintRestrictions | null) => void
}

/**
 * Open editions (AR-198): sell the work in one size instead of the file's whole range. The artist
 * sets one side, the other follows the proportions; unticked, buyers choose any size again. Ticking
 * starts at the smallest size, so the fields are never empty.
 */
export const OneSizeField = ({
  imageMeta,
  longEdgeBounds,
  restrictions,
  onChange,
}: OneSizeFieldProps) => {
  const { unit } = useStudioUnits()
  const size = getFixedPrintSize(restrictions, imageMeta)
  const setLongCm = (longCm: number | null) => onChange?.(withFixedLongCm(restrictions, longCm))
  return (
    <div className={c(styles.field, styles.oneSize)}>
      <h3 className={styles.label}>Print size</h3>
      <AdminCheckbox
        id="print-one-size"
        label="Sell in one size only"
        description="Buyers get this size and can't choose another. They still choose the paper, border and framing."
        checked={size !== null}
        onChange={(checked) => setLongCm(checked ? smallestLongCm(longEdgeBounds) : null)}
      />
      {size && (
        <CustomSizeInputs
          custom={SIZE_CUSTOM}
          aspectRatio={imageMeta.width / imageMeta.height}
          longEdgeBounds={longEdgeBounds}
          customSize={size}
          disabled={false}
          showSlider={false}
          unit={unit}
          onChange={({ widthCm, heightCm }) => setLongCm(Math.max(widthCm, heightCm))}
        />
      )}
    </div>
  )
}
