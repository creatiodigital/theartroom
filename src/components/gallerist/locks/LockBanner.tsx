'use client'

import { useState } from 'react'
import { LockSimple, PencilSimple } from '@phosphor-icons/react'

import { Callout } from '@/components/admin/ui/Callout'
import { Button } from '@/components/ui/Button'
import {
  LOCK_RECORD_NOUN,
  activeAgo,
  clockTime,
  type LockHolder,
  type LockRecordType,
} from '@/lib/gallerists/locks'

import styles from './locks.module.scss'
import { TakeOverModal } from './TakeOverModal'
import type { EditLock } from './useEditLock'

/** "Maria López (as Lucía Ferrer)": who holds it, and whom they view as. */
const holderName = (holder: LockHolder, full: boolean) => {
  const name = full ? holder.name : holder.firstName
  return holder.asName ? `${name} (as ${holder.asName})` : name
}

/**
 * The editor's lock banner (lock-states.dc.html §2 and §4, lock-readonly.dc.html): who is editing
 * and that this is read-only; the admin's Take over; "Eduardo took over editing" after a takeover;
 * "Maria has finished. Start editing" once it's free. Nothing while the lock is yours (the person
 * editing sees nothing extra) or still loading. The review-stage lock has its own notice (G2).
 */
export function LockBanner({
  lock,
  recordType,
  recordLabel,
  hasDraft = false,
  onViewDraft,
}: {
  lock: EditLock
  recordType: LockRecordType
  recordLabel: string
  /** There's an on-device draft of this record ("View my draft"). */
  hasDraft?: boolean
  onViewDraft?: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state } = lock
  const noun = LOCK_RECORD_NOUN[recordType]

  if (state.status === 'held') {
    const { holder } = state
    if (state.takenFromMe) {
      return (
        <Callout
          tone="amber"
          icon={LockSimple}
          title={`${holder.firstName} took over editing.`}
          action={
            hasDraft && onViewDraft ? (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.button}
                onClick={onViewDraft}
              >
                View my draft
              </Button>
            ) : undefined
          }
        >
          This {noun} is read-only for you now.
          {hasDraft ? ' Your unsaved changes are kept on this device as a draft.' : ''}
        </Callout>
      )
    }
    const since = clockTime(holder.since)
    return (
      <>
        <Callout
          tone="amber"
          icon={LockSimple}
          title={
            state.canTakeOver
              ? `${holderName(holder, true)} is editing this ${noun}`
              : `${holderName(holder, false)} is editing this ${noun}.`
          }
          action={
            state.canTakeOver ? (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.button}
                onClick={() => setConfirming(true)}
              >
                Take over
              </Button>
            ) : undefined
          }
        >
          {state.canTakeOver
            ? `(since ${since}, active ${activeAgo(holder.activeAt)}). You’re in read-only mode so you don’t overwrite each other.`
            : `You can look around. Editing opens again as soon as ${holder.firstName} is done.`}
        </Callout>
        {confirming && (
          <TakeOverModal
            holder={holder}
            recordType={recordType}
            recordLabel={recordLabel}
            busy={busy}
            onCancel={() => setConfirming(false)}
            onConfirm={async () => {
              setBusy(true)
              await lock.takeOver()
              setBusy(false)
              setConfirming(false)
            }}
          />
        )}
      </>
    )
  }

  if (state.status === 'free') {
    const who = state.previous?.firstName
    return (
      <Callout
        tone="info"
        icon={PencilSimple}
        title={who ? `${who} has finished.` : `Nobody is editing this ${noun} now.`}
        action={
          <Button
            variant="bare"
            font="dashboard"
            className={styles.dark}
            onClick={() => void lock.startEditing()}
          >
            Start editing
          </Button>
        }
      >
        {state.takenFromMe && hasDraft
          ? 'You can edit again. Your draft is still on this device.'
          : 'You can edit again.'}
      </Callout>
    )
  }

  return null
}
