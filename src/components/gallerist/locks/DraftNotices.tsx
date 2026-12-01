'use client'

import { ClockCounterClockwise } from '@phosphor-icons/react'

import { Callout } from '@/components/admin/ui/Callout'
import { Button } from '@/components/ui/Button'
import { clockTime, STALE_MESSAGE } from '@/lib/gallerists/locks'

import type { LocalDraft } from './localDraft'
import styles from './locks.module.scss'

/**
 * "Apply my draft" (lock-states.dc.html §4): an editable editor with a draft of this record on the
 * device offers to put it back over the latest version, or to drop it.
 */
export function ApplyDraftNotice({
  draft,
  onApply,
  onView,
  onDiscard,
}: {
  draft: LocalDraft
  onApply: () => void
  onView: () => void
  onDiscard: () => void
}) {
  return (
    <Callout
      tone="info"
      icon={ClockCounterClockwise}
      title="You have unsaved changes on this device."
      action={
        <div className={styles.actions}>
          <Button variant="bare" font="dashboard" className={styles.dark} onClick={onApply}>
            Apply my draft
          </Button>
          <Button variant="bare" font="dashboard" className={styles.button} onClick={onView}>
            View
          </Button>
          <Button variant="bare" font="dashboard" className={styles.button} onClick={onDiscard}>
            Discard
          </Button>
        </div>
      }
    >
      Kept since {clockTime(draft.savedAt)}. Apply puts them back into the form; then save as usual.
    </Callout>
  )
}

/**
 * A save refused by the version check (lock-states.dc.html §5): nothing was overwritten; open the
 * latest version (your changes go to the on-device draft first), or keep yours as a draft.
 */
export function StaleSaveNotice({
  onOpenLatest,
  onKeepDraft,
}: {
  onOpenLatest: () => void
  onKeepDraft: () => void
}) {
  const [first, ...rest] = STALE_MESSAGE.split('. ')
  return (
    <Callout
      tone="red"
      role="alert"
      title={`${first}.`}
      action={
        <div className={styles.actions}>
          <Button variant="bare" font="dashboard" className={styles.dark} onClick={onOpenLatest}>
            Open latest version
          </Button>
          <Button variant="bare" font="dashboard" className={styles.button} onClick={onKeepDraft}>
            Keep mine as a draft
          </Button>
        </div>
      }
    >
      {rest.join('. ')}
    </Callout>
  )
}
