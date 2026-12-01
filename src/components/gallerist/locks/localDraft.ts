'use client'

import { useCallback, useEffect, useState } from 'react'

import type { LockRecordType } from '@/lib/gallerists/locks'

/**
 * The on-device draft (docs/gallerists G3, decision 6): what an editor hadn't saved when an admin
 * took over, or when its save was refused as stale. Kept in this browser's localStorage only,
 * never sent anywhere; "Apply my draft" puts it back into the form over the latest version.
 */

export type DraftField = {
  /** The form's own key, for Apply my draft. */
  key: string
  /** What the panel calls it ("Short description"). */
  label: string
  value: string
  /** Rich text (HTML): the panel shows and copies its text. */
  html?: boolean
}

export type LocalDraft = { savedAt: string; fields: DraftField[] }

const storageKey = (userId: string, type: LockRecordType, id: string) =>
  `tar.draft.${userId}.${type}.${id}`

export const htmlToText = (html: string) => {
  if (typeof document === 'undefined') return html
  const element = document.createElement('div')
  element.innerHTML = html
  return (element.textContent ?? '').trim()
}

/** All of a draft as plain text, for Copy text. */
export const draftAsText = (draft: LocalDraft) =>
  draft.fields
    .map((field) => `${field.label}\n${field.html ? htmlToText(field.value) : field.value}`)
    .join('\n\n')

function read(key: string): LocalDraft | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LocalDraft
    return Array.isArray(parsed.fields) && parsed.fields.length > 0 ? parsed : null
  } catch {
    return null
  }
}

/**
 * One record's draft on this device, for the signed-in person (`userId`: the real person, so two
 * people sharing a computer don't see each other's).
 */
export function useLocalDraft(
  userId: string | null | undefined,
  type: LockRecordType,
  id: string | null,
) {
  const key = userId && id ? storageKey(userId, type, id) : null
  const [draft, setDraft] = useState<LocalDraft | null>(null)

  useEffect(() => {
    setDraft(key ? read(key) : null)
  }, [key])

  /** Keep these fields (nothing when there are none). Replaces an older draft of the record. */
  const keep = useCallback(
    (fields: DraftField[]) => {
      if (!key || fields.length === 0) return
      const next: LocalDraft = { savedAt: new Date().toISOString(), fields }
      try {
        window.localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // A full or blocked storage: the draft panel still shows it for this visit.
      }
      setDraft(next)
    },
    [key],
  )

  const discard = useCallback(() => {
    if (key) {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Nothing to do.
      }
    }
    setDraft(null)
  }, [key])

  return { draft, keep, discard }
}
