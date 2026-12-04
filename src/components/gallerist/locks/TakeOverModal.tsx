'use client'

import { UserSwitch } from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import {
  LOCK_RECORD_NOUN,
  activeAgo,
  type LockHolder,
  type LockRecordType,
} from '@/lib/gallerists/locks'

/**
 * "Take over editing?" (lock-states.dc.html §3): the admin's confirm before taking someone's lock.
 * Dark button, not red: nothing is lost (their unsaved changes stay on their device).
 */
export function TakeOverModal({
  holder,
  recordType,
  recordLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  holder: LockHolder
  recordType: LockRecordType
  recordLabel: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const noun = LOCK_RECORD_NOUN[recordType]
  const who = holder.firstName
  return (
    <AdminConfirmModal
      title="Take over editing?"
      icon={UserSwitch}
      message={
        <>
          <p>
            {who} is editing <strong>{recordLabel}</strong> right now (active{' '}
            {activeAgo(holder.activeAt)}).
          </p>
          <p>
            {who}’s editor switches to read-only, with a note that you took over. Anything {who}{' '}
            hasn’t saved stays on that device as a draft. It isn’t saved to the {noun}.
          </p>
          <p>The takeover is recorded in the audit log.</p>
        </>
      }
      confirmLabel="Take over"
      busy={busy}
      busyLabel="Taking over…"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
