import { useState, type ChangeEvent } from 'react'

import type { Unit } from '@/lib/units/format'
import { lengthText, lengthToCm } from '@/lib/units/lengthField'

const amount = (cm: string) => Number(cm.trim().replace(',', '.'))

/** "60." and "60" are the same length. */
const sameLength = (a: string, b: string) =>
  a === b || (a.trim() !== '' && b.trim() !== '' && amount(a) === amount(b))

/**
 * An input for a length kept in cm and typed in `unit`. What is typed stays as it is until the field
 * is left, or the unit or the size changes from elsewhere; then it is written from the cm kept.
 */
export function useLengthField({
  cm,
  unit,
  onChange,
  toCm = lengthToCm,
}: {
  /** As kept: '' when there is none. */
  cm: string
  unit: Unit
  onChange: (cm: string) => void
  /** What the form keeps of what was typed, when it isn't the text itself. */
  toCm?: (typed: string, unit: Unit) => string
}) {
  const [typed, setTyped] = useState<{ text: string; unit: Unit; cm: string } | null>(null)
  const typing = typed !== null && typed.unit === unit && sameLength(typed.cm, cm)
  return {
    value: typing ? typed.text : lengthText(cm, unit),
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const text = event.target.value
      const next = toCm(text, unit)
      setTyped({ text, unit, cm: next })
      onChange(next)
    },
    onBlur: () => setTyped(null),
  }
}
