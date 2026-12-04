'use client'

import { useId, useState, type ReactNode } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { STAGE_MOVES, STAGE_NOTE_MAX, type StageMove } from '@/lib/gallerists/stages'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

/** POST /api/exhibitions/[id]/stage. Resolves to the server's error text, or null when it moved. */
export async function postStageMove(
  exhibitionId: string,
  move: StageMove,
  note: string,
): Promise<string | null> {
  try {
    const res = await fetch(`/api/exhibitions/${encodeURIComponent(exhibitionId)}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ move, note }),
    })
    if (res.ok) return null
    const data: unknown = await res.json().catch(() => null)
    return data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : 'Something went wrong. Please try again.'
  } catch {
    return 'Could not reach the server. Please try again.'
  }
}

/**
 * One step of the flow, with its note when it has one (owner, 2026-12-04): Mark ready to publish
 * (an optional message for The Art Room), Send back to draft (the admin's note, required), Back to
 * draft (no note: leave `noteLabel` out). On success the page reloads, so every list and lock reads
 * the new stage.
 */
export function StageMoveModal({
  exhibitionId,
  move,
  title,
  message,
  noteLabel,
  noteHelp,
  confirmLabel,
  onClose,
}: {
  exhibitionId: string
  move: StageMove
  title: string
  message: ReactNode
  /** The note field's label; without it, no note field. */
  noteLabel?: string
  noteHelp?: string
  confirmLabel?: string
  onClose: () => void
}) {
  const required = STAGE_MOVES[move].note === 'required'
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
    const problem = await postStageMove(exhibitionId, move, note)
    if (problem) {
      setBusy(false)
      setError(problem)
      return
    }
    window.location.reload()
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
      confirmLabel={confirmLabel ?? STAGE_MOVES[move].label}
      busyLabel="Saving…"
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
