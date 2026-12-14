'use client'

import type { ChangeEvent } from 'react'

import { Input } from '@/components/ui/Input'
import { objectDimensionsText } from '@/lib/artwork/objectArtwork'
import { useStudioUnits } from '@/lib/units/useStudioUnits'

import formStyles from './ArtworkEditForm.module.scss'
import styles from './ObjectFields.module.scss'
import { RequiredMark } from './RequiredMark'
import { useLengthField } from './useLengthField'

/**
 * An Object's own form fields (docs/objects "What an Object has"), as the editor holds them:
 * what was typed ('' = not set; the server reads "12,5" too).
 */
export type ObjectFormFields = {
  heightCm: string
  widthCm: string
  depthCm: string
  weightKg: string
}

type Stored = {
  heightCm?: number | null
  widthCm?: number | null
  depthCm?: number | null
  weightKg?: number | null
}

const text = (n: number | null | undefined) => (typeof n === 'number' ? String(n) : '')

/** The form's Object fields from a loaded artwork (any type: the fields are simply empty). */
export const objectFormFields = (data: Stored): ObjectFormFields => ({
  heightCm: text(data.heightCm),
  widthCm: text(data.widthCm),
  depthCm: text(data.depthCm),
  weightKg: text(data.weightKg),
})

/** A typed amount, for the help lines only (the server validates what is saved). */
const typed = (value: string): number | null => {
  const n = Number(value.trim().replace(',', '.'))
  return value.trim() && Number.isFinite(n) && n > 0 ? n : null
}

type FieldsProps = {
  fields: ObjectFormFields
  onChange: (field: keyof ObjectFormFields, value: string | boolean) => void
}

type UnitFieldProps = {
  id: string
  label: string
  unit: string
  /** As a screen reader says it. */
  unitName: string
  value: string
  required: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
  onBlur?: () => void
}

function UnitField({
  id,
  label,
  unit,
  unitName,
  value,
  required,
  onChange,
  onBlur,
}: UnitFieldProps) {
  return (
    <div className={styles.unitField}>
      <div className={formStyles.labelRow}>
        <label htmlFor={id} className={formStyles.help}>
          {label}
          <span className="sr-only"> in {unitName}</span>
        </label>
        {required && !value.trim() && <RequiredMark />}
      </div>
      <span className={styles.unit}>
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          size="bare"
          className={styles.unitControl}
          inputClassName={styles.unitInput}
          value={value}
          required={required}
          onChange={onChange}
          onBlur={onBlur}
        />
        <span aria-hidden className={styles.unitName}>
          {unit}
        </span>
      </span>
    </div>
  )
}

/** A size: kept in cm, typed in the unit chosen at the top of the editor. */
function SizeField({
  cm,
  onChange,
  ...field
}: Pick<UnitFieldProps, 'id' | 'label' | 'required'> & {
  cm: string
  onChange: (cm: string) => void
}) {
  const { unit } = useStudioUnits()
  const input = useLengthField({ cm, unit, onChange })
  return <UnitField {...field} {...input} unit={unit} unitName={unit === 'in' ? 'inches' : 'cm'} />
}

/**
 * Details › Size (objects-editor.dc.html). No Edition: an Object is always sold as a unique piece
 * (owner, 2026-11-25), so there are no edition numbers or artist's proofs.
 */
export function ObjectSize({
  fields,
  onChange,
  help,
  required = false,
}: FieldsProps & {
  /** Each field says so until it's filled in (a unique piece: the courier needs all four). */
  required?: boolean
  /** Instead of how visitors read the size. */
  help?: string
}) {
  const size = objectDimensionsText({
    heightCm: typed(fields.heightCm),
    widthCm: typed(fields.widthCm),
    depthCm: typed(fields.depthCm),
  })
  return (
    <>
      <fieldset className={styles.group}>
        <legend className={formStyles.label}>Size</legend>
        <div className={styles.sizeRow}>
          <SizeField
            id="object-height"
            label="Height"
            cm={fields.heightCm}
            required={required}
            onChange={(v) => onChange('heightCm', v)}
          />
          <SizeField
            id="object-width"
            label="Width"
            cm={fields.widthCm}
            required={required}
            onChange={(v) => onChange('widthCm', v)}
          />
          <SizeField
            id="object-depth"
            label="Depth"
            cm={fields.depthCm}
            required={required}
            onChange={(v) => onChange('depthCm', v)}
          />
          <UnitField
            id="object-weight"
            label="Weight"
            unit="kg"
            unitName="kg"
            value={fields.weightKg}
            required={required}
            onChange={(e) => onChange('weightKg', e.target.value)}
          />
        </div>
        {help ? (
          <span className={formStyles.help}>{help}</span>
        ) : (
          size && (
            <span className={formStyles.help}>
              Visitors see it as {size}, or in inches if they switch.
            </span>
          )
        )}
      </fieldset>
    </>
  )
}
