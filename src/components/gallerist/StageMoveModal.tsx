'use client'

import type { ReactNode } from 'react'

import { NoteModal } from '@/components/admin/ui/NoteModal'
import { STAGE_MOVES, type StageMove } from '@/lib/gallerists/stages'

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
  return (
    <NoteModal
      title={title}
      message={message}
      noteLabel={noteLabel}
      noteHelp={noteHelp}
      required={STAGE_MOVES[move].note === 'required'}
      confirmLabel={confirmLabel ?? STAGE_MOVES[move].label}
      onConfirm={async (note) => {
        const problem = await postStageMove(exhibitionId, move, note)
        if (!problem) window.location.reload()
        return problem
      }}
      onClose={onClose}
    />
  )
}
