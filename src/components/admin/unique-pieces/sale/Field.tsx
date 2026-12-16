'use client'

import type { ReactNode } from 'react'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import { Input } from '@/components/ui/Input'

import styles from './Sale.module.scss'

/** A label, its text field and a line of help: the admin dialogs' own field. */
export function Field({
  id,
  label,
  optional,
  help,
  value,
  onChange,
  type = 'text',
  inputMode,
  placeholder,
  maxLength = 200,
}: {
  id: string
  label: string
  optional?: boolean
  help?: ReactNode
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'email' | 'tel' | 'url' | 'date'
  inputMode?: 'decimal'
  placeholder?: string
  maxLength?: number
}) {
  return (
    <div className={form.field}>
      <label className={form.label} htmlFor={id}>
        {label} {optional && <span className={form.hint}>(optional)</span>}
      </label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        size="bare"
        inputClassName={form.input}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
      {help && <span className={styles.help}>{help}</span>}
    </div>
  )
}

/** The same, for a longer text. */
export function NoteField({
  id,
  label,
  optional,
  value,
  onChange,
  rows = 3,
}: {
  id: string
  label: string
  optional?: boolean
  value: string
  onChange: (value: string) => void
  rows?: number
}) {
  return (
    <div className={form.field}>
      <label className={form.label} htmlFor={id}>
        {label} {optional && <span className={form.hint}>(optional)</span>}
      </label>
      <textarea
        id={id}
        rows={rows}
        maxLength={1000}
        className={form.input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
