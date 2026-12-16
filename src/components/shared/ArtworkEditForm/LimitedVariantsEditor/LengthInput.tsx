import { Input } from '@/components/ui/Input'
import type { Unit } from '@/lib/units/format'
import { lengthToCm } from '@/lib/units/lengthField'

import { useLengthField } from '../useLengthField'
import styles from './LimitedVariantsEditor.module.scss'

type LengthInputProps = {
  id: string
  /** 0: none yet, the field is empty. */
  cm: number
  unit: Unit
  /** Kept in whole cm (a border). */
  whole?: boolean
  disabled: boolean
  invalid: boolean
  onChange: (cm: number) => void
}

/** A variant's sheet or border: kept in cm, typed in the unit chosen at the top of the editor. */
export function LengthInput({
  id,
  cm,
  unit,
  whole,
  disabled,
  invalid,
  onChange,
}: LengthInputProps) {
  const text = (value: number) => (value > 0 ? String(value) : '')
  const input = useLengthField({
    cm: text(cm),
    unit,
    toCm: (typed, from) => {
      const value = Number(lengthToCm(typed, from, whole ? 1 : 0.1).replace(',', '.'))
      return text(whole ? Math.round(value) : value)
    },
    onChange: (next) => onChange(Number(next)),
  })
  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      size="bare"
      inputClassName={styles.input}
      disabled={disabled}
      invalid={invalid}
      {...input}
    />
  )
}
