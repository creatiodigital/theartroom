import type { PrintRestrictions } from '../types'
import { TPS_SIZE_BOUNDS } from './data'
import {
  getPrintLongEdgeBounds,
  type ImageMeta,
  type PrintLongEdgeBounds,
  type PrintSize,
} from './sizeBounds'

/**
 * AR-198: an open edition the artist sells in ONE size
 * (docs/superpowers/specs/2026-12-08-open-edition-fixed-size-design.md).
 *
 * Only the print's long side is stored (`printOptions.fixedLongCm`, on the size fields' 0.1 cm
 * grid); the other follows the file's proportions, and comes back as the exact side the artist
 * typed. The editor, the artwork page, the "From" price, the configurator and checkout all ask
 * `getFixedPrintSize`, so they can't disagree.
 */

const STEPS_PER_CM = 1 / TPS_SIZE_BOUNDS.stepCm
/** Onto the grid. The inner rounding absorbs float noise (20.1 × 10 = 200.99999…). */
const toGrid = (cm: number, round: (steps: number) => number) =>
  round(Math.round(cm * STEPS_PER_CM * 1000) / 1000) / STEPS_PER_CM

/** The smallest long side on the grid this file sells at (20 cm on the short side). */
export const smallestLongCm = (bounds: PrintLongEdgeBounds) => toGrid(bounds.minLongCm, Math.ceil)

/** The stored long side, or null: no fixed size, or a value that isn't one. Takes the raw column. */
function fixedLongCmOf(printOptions: unknown): number | null {
  if (!printOptions || typeof printOptions !== 'object') return null
  const value = (printOptions as PrintRestrictions).fixedLongCm
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/**
 * The one size an open edition is sold in, or null for the standard range. A file that can't print
 * the stored size (replaced since) gets the nearest size it can.
 */
export function getFixedPrintSize(printOptions: unknown, meta: ImageMeta | null): PrintSize | null {
  const stored = fixedLongCmOf(printOptions)
  const bounds = getPrintLongEdgeBounds(meta)
  if (stored === null || !bounds) return null
  const longCm = Math.max(
    Math.min(toGrid(stored, Math.round), toGrid(bounds.maxLongCm, Math.floor)),
    smallestLongCm(bounds),
  )
  const shortCm = toGrid(longCm * bounds.aspect, Math.round)
  return bounds.isPortrait
    ? { widthCm: shortCm, heightCm: longCm }
    : { widthCm: longCm, heightCm: shortCm }
}

/** The restrictions with the fixed size set, or removed (null); the rest as it was. */
export function withFixedLongCm(
  restrictions: PrintRestrictions | null,
  longCm: number | null,
): PrintRestrictions | null {
  const { fixedLongCm: _previous, ...rest } = restrictions ?? {}
  if (longCm !== null) return { ...rest, fixedLongCm: longCm }
  return Object.keys(rest).length === 0 ? null : rest
}
