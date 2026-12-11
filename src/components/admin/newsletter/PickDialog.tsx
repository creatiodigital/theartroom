'use client'

import { useId, useState, type FormEvent } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'

import { PICK_WORDS, optionsFor, type PickContent, type PickKind } from './pick'

import styles from './Newsletter.module.scss'

/** Which exhibition, or which artist, a block shows. */
export function PickDialog({
  kind,
  content,
  picked,
  onPick,
  onClose,
}: {
  kind: PickKind
  content: PickContent
  picked: string
  onPick: (id: string) => void
  onClose: () => void
}) {
  const formId = useId()
  const options = optionsFor(kind, content)
  const [choice, setChoice] = useState(
    options.some((option) => option.id === picked) ? picked : (options[0]?.id ?? ''),
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (choice) onPick(choice)
  }

  return (
    <AdminConfirmModal
      title={PICK_WORDS[kind].title}
      icon={null}
      message={
        <form id={formId} className={styles.form} onSubmit={submit}>
          {options.length === 0 ? (
            <p className={styles.hint}>{PICK_WORDS[kind].none}</p>
          ) : (
            <AdminSelect
              label={PICK_WORDS[kind].label}
              size="form"
              value={choice}
              onChange={setChoice}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </AdminSelect>
          )}
        </form>
      }
      confirmLabel="Choose"
      confirmDisabled={!choice}
      form={formId}
      onCancel={onClose}
    />
  )
}
