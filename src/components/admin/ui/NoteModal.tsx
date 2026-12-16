'use client'

import { useId, useState, type ReactNode } from 'react'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { STAGE_NOTE_MAX } from '@/lib/gallerists/stages'

import { AdminConfirmModal } from './AdminConfirmModal'

type NoteModalProps = {
  title: string
  message: ReactNode
  /** The note field's label; without it, no note field. */
  noteLabel?: string
  noteHelp?: string
  /** Refused while empty, on confirm. */
  required?: boolean
  confirmLabel: string
  /** Resolves to what went wrong (the window stays, with the note), or null when it's done. */
  onConfirm: (note: string) => Promise<string | null>
  onClose: () => void
}

/**
 * A decision with a note to whoever it concerns (docs/gallerists G2, docs/unique-sales UQ5): the
 * field, its error under it, and the buttons. Closing it once done is the caller's.
 */
export function NoteModal({
  title,
  message,
  noteLabel,
  noteHelp,
  required = false,
  confirmLabel,
  onConfirm,
  onClose,
}: NoteModalProps) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fieldId = useId()

  const confirm = async () => {
    if (required && !note.trim()) {
      setError('Write a note first.')
      return
    }
    setBusy(true)
    setError('')
    const problem = await onConfirm(note)
    if (problem) {
      setBusy(false)
      setError(problem)
    }
  }

  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={title}
      message={
        noteLabel ? (
          <div className={page.field}>
            <div>{message}</div>
            <label htmlFor={fieldId} className={page.label}>
              {noteLabel}
            </label>
            <textarea
              id={fieldId}
              rows={4}
              className={page.textarea}
              value={note}
              maxLength={STAGE_NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              required={required}
              aria-invalid={error && required && !note.trim() ? true : undefined}
            />
            {noteHelp && <p className={page.help}>{noteHelp}</p>}
          </div>
        ) : (
          message
        )
      }
      warning={error || undefined}
      confirmLabel={confirmLabel}
      busyLabel="Saving…"
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
