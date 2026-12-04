'use client'

import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'

import { LOCK_RECORD_NOUN, type LockRecordType } from '@/lib/gallerists/locks'

import { ApplyDraftNotice, StaleSaveNotice } from './DraftNotices'
import { LocalDraftPanel } from './LocalDraftPanel'
import { LockBanner } from './LockBanner'
import { useLocalDraft, type DraftField, type LocalDraft } from './localDraft'
import { useEditLock, type EditLock } from './useEditLock'

/**
 * Everything a form editor needs for docs/gallerists G3, in one place: the lock (read-only when
 * someone else edits, Take over, Start editing), the on-device draft (kept when an admin takes
 * over or a save is refused as stale; Apply my draft), and the stale-save notice. The editor
 * places `notices` at its top, wraps its fields in <ReadOnlyScope readOnly={readOnly}>, sends its
 * record's `editVersion` with each form save, and reports a refused save with `refused`.
 */

type Options = {
  recordType: LockRecordType
  recordId: string | null
  /** The record's name, for the Take over dialog. */
  recordLabel: string
  /** false: no lock (e.g. a read-only review stage the page shows on its own). Default true. */
  enabled?: boolean
  /** Load the record again (after a takeover, Start editing, Open latest version). */
  reload: () => void
  /** The form's unsaved fields right now, for the draft. Empty when nothing is unsaved. */
  draftFields: () => DraftField[]
  /** Put a draft's fields back into the form. */
  applyDraft: (fields: DraftField[]) => void
  /** The 3D editor's artwork window: the lock banner's shorter wording (lock-states §7). */
  compact?: boolean
}

export type GuardedEditor = {
  lock: EditLock
  /** Fields off: someone else edits it, its stage locks it, or the lock's first answer is on its way. */
  readOnly: boolean
  /**
   * Saves off: someone else edits it or its stage locks it. Not while the lock's first answer is
   * on its way: a save pressed then goes to the server, which refuses it over someone else's lock
   * (and `refused` says so), instead of being dropped without a word.
   */
  saveBlocked: boolean
  /** The banners and notices, for the top of the editor. */
  notices: ReactNode
  /**
   * A save's refusal: true when it was the lock's or the version's (the notices say it), so the
   * editor shows no error of its own.
   */
  refused: (body: unknown) => boolean
  /** A save went through: the draft it may have applied is done with. */
  saved: () => void
  draft: LocalDraft | null
}

const codeOf = (body: unknown) =>
  body && typeof body === 'object' && 'code' in body ? (body as { code?: unknown }).code : null

export function useGuardedEditor({
  recordType,
  recordId,
  recordLabel,
  enabled = true,
  reload,
  draftFields,
  applyDraft,
  compact = false,
}: Options): GuardedEditor {
  const { data: session } = useSession()
  const { draft, keep, discard } = useLocalDraft(session?.user?.id, recordType, recordId)
  const [stale, setStale] = useState(false)
  const [viewingDraft, setViewingDraft] = useState(false)
  const [applied, setApplied] = useState(false)

  const fieldsRef = useRef(draftFields)
  fieldsRef.current = draftFields
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  const lock = useEditLock({
    recordType,
    recordId,
    enabled,
    onRegained: () => {
      setStale(false)
      reloadRef.current()
    },
    onTakenOver: () => keep(fieldsRef.current()),
  })

  const refused = useCallback(
    (body: unknown) => {
      const code = codeOf(body)
      if (code === 'stale') {
        setStale(true)
        return true
      }
      if (code === 'editing') {
        // Someone else holds it now: keep what wasn't saved; the lock's next tick turns it read-only.
        keep(fieldsRef.current())
        return true
      }
      return false
    },
    [keep],
  )

  const saved = useCallback(() => {
    setStale(false)
    if (applied) {
      discard()
      setApplied(false)
    }
  }, [applied, discard])

  const noun = LOCK_RECORD_NOUN[recordType]
  const notices = (
    <>
      <LockBanner
        lock={lock}
        recordType={recordType}
        recordLabel={recordLabel}
        hasDraft={!!draft}
        onViewDraft={() => setViewingDraft(true)}
        compact={compact}
      />
      {stale && (
        <StaleSaveNotice
          onOpenLatest={() => {
            keep(fieldsRef.current())
            setStale(false)
            reloadRef.current()
          }}
          onKeepDraft={() => {
            keep(fieldsRef.current())
            setViewingDraft(true)
          }}
        />
      )}
      {lock.editable && draft && !stale && !applied && (
        <ApplyDraftNotice
          draft={draft}
          onApply={() => {
            applyDraft(draft.fields)
            setApplied(true)
          }}
          onView={() => setViewingDraft(true)}
          onDiscard={discard}
        />
      )}
      {viewingDraft && draft && (
        <LocalDraftPanel
          draft={draft}
          recordNoun={noun}
          onDiscard={discard}
          onClose={() => setViewingDraft(false)}
        />
      )}
    </>
  )

  return {
    lock,
    readOnly: !lock.editable,
    saveBlocked: !lock.editable && lock.state.status !== 'loading',
    notices,
    refused,
    saved,
    draft,
  }
}
