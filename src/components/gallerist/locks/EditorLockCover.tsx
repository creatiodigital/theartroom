'use client'

import { useState } from 'react'
import Link from 'next/link'

import { AdminDialogProvider } from '@/components/admin/shell/AdminDialogContext'
import { Button } from '@/components/ui/Button'
import { LOCK_RECORD_NOUN, activeAgo, clockTime, type LockHolder } from '@/lib/gallerists/locks'
import { LOCKED_MESSAGE } from '@/lib/gallerists/stages'

import styles from './locks.module.scss'
import { TakeOverModal } from './TakeOverModal'
import type { EditLock } from './useEditLock'

const who = (holder: LockHolder, full: boolean) => {
  const name = full ? holder.name : holder.firstName
  return holder.asName ? `${name} (as ${holder.asName})` : name
}

/**
 * The 3D editor while it's read-only (docs/gallerists G3): someone else is editing the exhibition,
 * an admin took it over, or its review stage locks it (G2). The editor's tools aren't mounted at
 * all; the room can still be seen through View 3D room. The admin's Take over and Start editing
 * load the editor fresh.
 */
export function EditorLockCover({
  lock,
  exhibitionLabel,
  viewHref,
  backHref,
}: {
  lock: EditLock
  exhibitionLabel: string
  /** The signed-in preview of the room. */
  viewHref: string
  /** The exhibition's settings. */
  backHref: string
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const { state } = lock
  const noun = LOCK_RECORD_NOUN.exhibition

  let title = ''
  let text = ''
  if (state.status === 'held' && state.takenFromMe) {
    title = `${state.holder.firstName} took over editing.`
    text = `The 3D editor is read-only for you now. Changes you hadn’t saved here weren’t saved to the ${noun}.`
  } else if (state.status === 'held') {
    title = `${who(state.holder, state.canTakeOver)} is editing this ${noun}.`
    text = state.canTakeOver
      ? `Since ${clockTime(state.holder.since)}, active ${activeAgo(state.holder.activeAt)}. The 3D editor is read-only so you don’t overwrite each other.`
      : `You can look around the 3D room. Editing opens again as soon as ${state.holder.firstName} is done.`
  } else if (state.status === 'free') {
    title = state.previous
      ? `${state.previous.firstName} has finished.`
      : 'Nobody is editing it now.'
    text = 'You can edit the 3D room again.'
  } else if (state.status === 'stage') {
    title = 'Marked ready to publish.'
    text = LOCKED_MESSAGE
  }

  // Its own dialog layer: the 3D editor isn't inside the studio shell that provides one.
  return (
    <AdminDialogProvider>
      <div className={styles.cover}>
        <div className={styles.coverCard} role="alertdialog" aria-labelledby="lock-cover-title">
          <h1 id="lock-cover-title" className={styles.coverTitle}>
            {title}
          </h1>
          <p className={styles.coverText}>
            <strong>{exhibitionLabel}</strong>. {text}
          </p>
          <div className={styles.actions}>
            {state.status === 'free' && (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.dark}
                onClick={() => void lock.startEditing()}
              >
                Start editing
              </Button>
            )}
            {state.status === 'held' && state.canTakeOver && !state.takenFromMe && (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.dark}
                onClick={() => setConfirming(true)}
              >
                Take over
              </Button>
            )}
            <Link href={viewHref} prefetch={false} className={styles.button}>
              View 3D room
            </Link>
            <Link href={backHref} prefetch={false} className={styles.button}>
              Exhibition settings
            </Link>
          </div>
        </div>
        {confirming && state.status === 'held' && (
          <TakeOverModal
            holder={state.holder}
            recordType="exhibition"
            recordLabel={exhibitionLabel}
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
      </div>
    </AdminDialogProvider>
  )
}
