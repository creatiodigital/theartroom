'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  LOCK_HEARTBEAT_SECONDS,
  type LockHolder,
  type LockRecordType,
  type LockReply,
} from '@/lib/gallerists/locks'

/**
 * An editor's lock on its record (docs/gallerists G3). Opening the editor takes the lock and keeps
 * it with a heartbeat every LOCK_HEARTBEAT_SECONDS; closing it lets go. When someone else holds
 * it, the editor is read-only and watches for them to finish ("Maria has finished. Start
 * editing"); when an admin takes it over, the editor turns read-only at the next heartbeat.
 *
 * The server decides (POST /api/locks) and refuses saves on its own; this only drives the UI.
 */

export type EditLockState =
  /** Asking for the first time. Read-only until answered. */
  | { status: 'loading' }
  /** Not locking (no record yet, turned off, or the lock service didn't answer): editable. */
  | { status: 'off' }
  | { status: 'mine' }
  | { status: 'held'; holder: LockHolder; canTakeOver: boolean; takenFromMe: boolean }
  /** It was someone else's; they finished. Editing again needs "Start editing". */
  | { status: 'free'; previous: LockHolder | null; takenFromMe: boolean }
  /** Read-only for its review stage (G2), not because of a person. */
  | { status: 'stage' }

export type EditLock = {
  state: EditLockState
  /** Fields, uploaders and saves are on. */
  editable: boolean
  /** The admin's Take over (after the confirm): the lock is theirs. True when it worked. */
  takeOver: () => Promise<boolean>
  /** "Start editing" once the other person finished. True when the lock is now yours. */
  startEditing: () => Promise<boolean>
}

type Options = {
  recordType: LockRecordType
  /** null while the record isn't loaded yet. */
  recordId: string | null
  /** false: no lock at all (e.g. the viewer can't edit the record anyway). Default true. */
  enabled?: boolean
  /**
   * The editor got the lock back after someone else held it (Take over, Start editing): reload the
   * record, which may have changed meanwhile.
   */
  onRegained?: () => void
  /** An admin took it over from you: keep what isn't saved (the on-device draft). */
  onTakenOver?: () => void
}

const post = async (
  recordType: LockRecordType,
  recordId: string,
  action: 'acquire' | 'peek' | 'take-over',
): Promise<LockReply | null> => {
  try {
    const response = await fetch('/api/locks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recordType, recordId, action }),
    })
    if (!response.ok) return null
    return (await response.json()) as LockReply
  } catch {
    return null
  }
}

/** Let go, also while the page unloads (a beacon survives the tab closing). */
const release = (recordType: LockRecordType, recordId: string, unloading = false) => {
  const body = JSON.stringify({ recordType, recordId, action: 'release' })
  if (unloading && typeof navigator !== 'undefined' && navigator.sendBeacon) {
    navigator.sendBeacon('/api/locks', new Blob([body], { type: 'application/json' }))
    return
  }
  void fetch('/api/locks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {})
}

export function useEditLock({
  recordType,
  recordId,
  enabled = true,
  onRegained,
  onTakenOver,
}: Options): EditLock {
  const [state, setState] = useState<EditLockState>(
    enabled && recordId ? { status: 'loading' } : { status: 'off' },
  )
  const stateRef = useRef(state)
  stateRef.current = state
  const callbacks = useRef({ onRegained, onTakenOver })
  callbacks.current = { onRegained, onTakenOver }

  const active = enabled && !!recordId

  /** A reply, read against what the editor was doing. */
  const apply = useCallback((reply: LockReply | null, first = false) => {
    const previous = stateRef.current
    if (!reply) {
      // The lock service didn't answer. First time: editable (the server still refuses a save
      // over someone else's lock); later, keep the current state until the next tick.
      if (first) setState({ status: 'off' })
      return
    }
    if (reply.status === 'mine') {
      setState({ status: 'mine' })
      return
    }
    if (reply.status === 'held') {
      if (previous.status === 'mine' && reply.takenFromMe) callbacks.current.onTakenOver?.()
      setState(reply)
      return
    }
    if (reply.status === 'stage') {
      setState({ status: 'stage' })
      return
    }
    // free: only meaningful to an editor that was waiting for someone.
    if (previous.status === 'held') {
      setState({ status: 'free', previous: previous.holder, takenFromMe: previous.takenFromMe })
    } else if (previous.status !== 'free') {
      setState({ status: 'free', previous: null, takenFromMe: false })
    }
  }, [])

  // Take the lock on open; then keep it (mine) or watch it (someone else's, or free).
  useEffect(() => {
    if (!active || !recordId) {
      setState({ status: 'off' })
      return
    }
    let cancelled = false
    setState({ status: 'loading' })
    void post(recordType, recordId, 'acquire').then((reply) => {
      if (!cancelled) apply(reply, true)
    })

    const tick = () => {
      const current = stateRef.current.status
      // Mine (or the service blinked): the heartbeat. Someone else's: watch without taking it.
      const action = current === 'mine' || current === 'off' ? 'acquire' : 'peek'
      if (current === 'loading' || current === 'stage') return
      void post(recordType, recordId, action).then((reply) => {
        if (!cancelled) apply(reply)
      })
    }
    const timer = window.setInterval(tick, LOCK_HEARTBEAT_SECONDS * 1000)
    // A tab coming back from the background asks at once (its timers were slowed down).
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    const onPageHide = () => {
      if (stateRef.current.status === 'mine') release(recordType, recordId, true)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onPageHide)
      if (stateRef.current.status === 'mine') release(recordType, recordId)
    }
  }, [active, recordType, recordId, apply])

  const takeOver = useCallback(async () => {
    if (!recordId) return false
    const reply = await post(recordType, recordId, 'take-over')
    if (reply?.status !== 'mine') {
      apply(reply)
      return false
    }
    setState({ status: 'mine' })
    callbacks.current.onRegained?.()
    return true
  }, [recordType, recordId, apply])

  const startEditing = useCallback(async () => {
    if (!recordId) return false
    const reply = await post(recordType, recordId, 'acquire')
    if (reply?.status !== 'mine') {
      apply(reply)
      return false
    }
    setState({ status: 'mine' })
    callbacks.current.onRegained?.()
    return true
  }, [recordType, recordId, apply])

  return {
    state,
    editable: state.status === 'mine' || state.status === 'off',
    takeOver,
    startEditing,
  }
}
