/**
 * Editing locks and presence (docs/gallerists G3, lock-states.dc.html): one person edits a record at
 * a time, everyone else gets read-only mode, and only an admin can take over. THE timings and the
 * shapes the API and the editors share. Pure: client code reads it too. The server side is
 * ./editLocks.
 */

export const LOCK_RECORD_TYPES = ['artist', 'artwork', 'exhibition'] as const
export type LockRecordType = (typeof LOCK_RECORD_TYPES)[number]

export const isLockRecordType = (value: unknown): value is LockRecordType =>
  typeof value === 'string' && (LOCK_RECORD_TYPES as readonly string[]).includes(value)

/** An open editor says it's still there this often (decision 6). */
export const LOCK_HEARTBEAT_SECONDS = 15
/** A lock with no heartbeat for this long is free (a closed laptop, a forgotten tab). */
export const LOCK_EXPIRY_MINUTES = 10
/** "Online" in Active now: any signed-in page's heartbeat in the last 2 minutes. */
export const ONLINE_MINUTES = 2
/** Every signed-in page (studio, gallerist, admin) says it's open this often. */
export const PRESENCE_HEARTBEAT_SECONDS = 60
/** Active now also lists who was here within this many minutes ("active 3 min ago"). */
export const RECENT_MINUTES = LOCK_EXPIRY_MINUTES

/** "this exhibition", for the banners and refusals. The artist record is their profile. */
export const LOCK_RECORD_NOUN: Record<LockRecordType, string> = {
  artist: 'profile',
  artwork: 'artwork',
  exhibition: 'exhibition',
}

/** Who holds a lock, as the others see it. */
export type LockHolder = {
  name: string
  firstName: string
  role: string
  /** Whom they view as (impersonation), if anyone. */
  asName: string | null
  /** When they opened it, and their last heartbeat. ISO. */
  since: string
  activeAt: string
}

/**
 * What POST /api/locks answers:
 *  - mine: you're editing;
 *  - held: someone else is (`takenFromMe`: an admin took it over from you);
 *  - free: nobody is (for an editor that was read-only: "Maria has finished");
 *  - stage: read-only for its review stage (G2), not because of a person.
 */
export type LockReply =
  | { status: 'mine' }
  | { status: 'held'; holder: LockHolder; canTakeOver: boolean; takenFromMe: boolean }
  | { status: 'free' }
  | { status: 'stage' }

export type LockAction = 'acquire' | 'peek' | 'release' | 'take-over'

export const isLockAction = (value: unknown): value is LockAction =>
  value === 'acquire' || value === 'peek' || value === 'release' || value === 'take-over'

/** A save refused because the record changed since the form loaded it (the version check). */
export const STALE_MESSAGE =
  'This was changed by someone else since you opened it. Your changes weren’t saved, so nothing got overwritten.'

/** A save refused because someone else holds the record's lock. */
export const editingMessage = (holderName: string, recordType: LockRecordType) =>
  `${holderName} is editing this ${LOCK_RECORD_NOUN[recordType]} right now, so this change wasn’t saved.`

/** "20 seconds ago", "3 min ago", "just now": the banners' "active …". */
export function activeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds} seconds ago`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes === 1 ? '1 min ago' : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`
}

/** "10:52": the badges' and banners' "since". */
export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
