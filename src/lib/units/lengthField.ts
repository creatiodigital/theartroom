import { CM_PER_INCH, toUnit, type Unit } from './format'

/**
 * A length as a form field holds it: the text of an amount in cm ('' = not set). These two read it
 * from, and write it in, the unit the person types in.
 */

// 24, 23.6, 23,6, 5/8, 23 5/8 or 23-5/8 (a tape measure's), with or without the unit.
const INCHES = /^(?:(\d+(?:[.,]\d*)?|[.,]\d+)|(?:(\d+)[\s-]+)?(\d+)\/(\d+))\s*(?:"|″|in)?$/

function readInches(typed: string): number | null {
  const match = INCHES.exec(typed.trim())
  if (!match) return null
  const [, decimal, whole, top, bottom] = match
  const value = decimal
    ? Number(decimal.replace(',', '.'))
    : Number(whole ?? 0) + Number(top) / Number(bottom)
  return Number.isFinite(value) && value > 0 ? value : null
}

/**
 * What was typed, in cm on the field's grid (0.1 cm, as every stored size). What is no length stays
 * as typed, so the save refuses it instead of guessing.
 */
export function lengthToCm(typed: string, unit: Unit, stepCm = 0.1): string {
  if (unit === 'cm') return typed
  const inches = readInches(typed)
  if (inches === null) return typed
  return String(Number((Math.round((inches * CM_PER_INCH) / stepCm) * stepCm).toFixed(1)))
}

/** A field's cm, written in the unit: 60 → "23.6". */
export function lengthText(cm: string, unit: Unit): string {
  const value = Number(cm.trim().replace(',', '.'))
  if (unit === 'cm' || !cm.trim() || !Number.isFinite(value)) return cm
  return String(toUnit(value, unit))
}
