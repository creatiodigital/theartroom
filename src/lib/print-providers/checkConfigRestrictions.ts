/**
 * Provider-agnostic guard: does this WizardConfig respect the artist's
 * per-artwork restrictions? Used by the server-side payment intent
 * handler to reject configs whose option got artist-vetoed between the
 * wizard pickup and the buyer hitting Pay.
 *
 * For each enum dimension with an allow-list set, the buyer's chosen
 * option must be in it. A work sold in one size (AR-198) must be ordered
 * at that size. Borders are always the buyer's.
 */
import type { Catalog, PrintRestrictions, WizardConfig } from './types'
import { dimensionAllowList, findSizeDimension, isDimensionVisible } from './configHelpers'
import { getFixedPrintSize } from './printspace/fixedSize'
import type { ImageMeta } from './printspace/sizeBounds'

/** Half the size fields' 0.1 cm step: the same size, whatever the float noise. */
const SAME_SIZE_CM = 0.05

export type RestrictionClash = {
  /** The dimension that clashed (catalog dim id). */
  dimensionId: string
  /** Display label for the dimension, for error messaging. */
  dimensionLabel: string
}

/**
 * Returns the first dimension that violates the restriction (so the
 * caller can render a specific error like "the paper you chose isn't
 * available any more"), or null if everything passes.
 */
export function findConfigRestrictionClash(
  catalog: Catalog,
  config: WizardConfig,
  restrictions: PrintRestrictions | null | undefined,
  /** The original's pixels: the fixed size's other side follows them. */
  imageMeta: ImageMeta | null,
): RestrictionClash | null {
  const fixedSize = getFixedPrintSize(restrictions, imageMeta)
  if (fixedSize) {
    const size = config.customSize
    const same =
      !!size &&
      Math.abs(size.widthCm - fixedSize.widthCm) < SAME_SIZE_CM &&
      Math.abs(size.heightCm - fixedSize.heightCm) < SAME_SIZE_CM
    if (!same) {
      const dim = findSizeDimension(catalog)
      return { dimensionId: dim?.id ?? 'size', dimensionLabel: dim?.label ?? 'Print size' }
    }
  }
  if (!restrictions?.allowed) return null
  for (const dim of catalog.dimensions) {
    if (dim.kind !== 'enum') continue
    if (!isDimensionVisible(dim, config, catalog)) continue
    const allowed = dimensionAllowList(restrictions, dim.id)
    if (!allowed) continue
    const value = config.values[dim.id]
    if (!value) continue
    if (!allowed.includes(value)) {
      return { dimensionId: dim.id, dimensionLabel: dim.label }
    }
  }
  return null
}
