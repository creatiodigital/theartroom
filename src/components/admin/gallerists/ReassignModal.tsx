'use client'

import { useId, useState } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'

import { CutStartsNote } from './CutEditing'
import { firstNameOf, setManagedBy } from './galleristsApi'
import styles from './Gallerists.module.scss'

export type ReassignTarget = {
  id: string | null
  name: string
  /** A gallerist who gets a cut (docs/gallerist-cut, the cut switch). */
  cutEnabled?: boolean
}

const YOU: ReassignTarget = { id: null, name: 'The Art Room (you)' }

const list = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * One confirm for every move (docs/gallerists G6, admin-gallerist-dialogs §3, §6, §7): Remove
 * from Maria, Move to another gallerist, Managed by. One artist or many. With `to`, the target is
 * fixed; without it, a picker of `targets` comes first. Not destructive: the button is dark.
 */
export function ReassignModal({
  artists,
  from,
  to,
  targets = [],
  onDone,
  onClose,
}: {
  artists: { id: string; name: string }[]
  /** Who manages them now: a gallerist's full name, or null for The Art Room. */
  from: string | null
  to?: ReassignTarget
  targets?: ReassignTarget[]
  onDone: (message: string) => void
  onClose: () => void
}) {
  const pickerId = useId()
  const choices = [YOU, ...targets].filter((t) => (from === null ? t.id !== null : true))
  const [picked, setPicked] = useState<ReassignTarget | null>(to ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const target = to ?? picked
  const names = artists.map((a) => a.name)
  const one = artists.length === 1
  const who = one ? names[0] : `${artists.length} artists`
  const fromFirst = from ? firstNameOf(from) : null
  const toGallerist = target && target.id !== null ? target : null

  const title = to
    ? to.id === null
      ? `Remove ${who} from ${fromFirst}?`
      : `Move ${who} to ${to.name}?`
    : `Who manages ${who}?`

  const confirm = async () => {
    if (!target) {
      setError('Choose who manages them.')
      return
    }
    setBusy(true)
    setError('')
    const failed = await setManagedBy(
      artists.map((a) => a.id),
      target.id,
    )
    if (failed) {
      setBusy(false)
      setError(failed)
      return
    }
    onDone(
      target.id === null
        ? `${list(names)} ${one ? 'is' : 'are'} back with you.`
        : `${list(names)} ${one ? 'is' : 'are'} now managed by ${target.name}.`,
    )
  }

  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={title}
      message={
        <div className={styles.dialog}>
          {!to && (
            <AdminSelect
              id={pickerId}
              label="Managed by"
              size="form"
              value={picked ? (picked.id ?? 'you') : ''}
              onChange={(value) =>
                setPicked(choices.find((c) => (c.id ?? 'you') === value) ?? null)
              }
            >
              <option value="" disabled>
                Choose…
              </option>
              {choices.map((c) => (
                <option key={c.id ?? 'you'} value={c.id ?? 'you'}>
                  {c.name}
                </option>
              ))}
            </AdminSelect>
          )}
          {target && (
            <ul className={styles.facts}>
              <li>
                <strong>{list(names)}</strong>{' '}
                {target.id === null
                  ? `${one ? 'comes' : 'come'} back to you, with all their artworks and exhibitions. You can give them to a gallerist again whenever you like.`
                  : `${one ? 'moves' : 'move'}${fromFirst ? ` from ${from}` : ''} to ${target.name}, with all their artworks and exhibitions.`}
              </li>
              {fromFirst && (
                <li>
                  {fromFirst} loses access to {one ? names[0] : 'them'} right away. If {fromFirst}{' '}
                  is editing something of theirs, the lock is released and the unsaved changes stay
                  on that device as a draft.
                </li>
              )}
              <li>Their exhibitions keep their stage.</li>
              <li>
                {fromFirst && toGallerist
                  ? 'Both gallerists get an email.'
                  : fromFirst
                    ? `${fromFirst} gets a short email.`
                    : `${toGallerist?.name} sees them on the dashboard right away.`}{' '}
                {one ? `${names[0]} isn’t notified.` : 'The artists aren’t notified.'}
              </li>
              <li>Recorded in the audit log.</li>
            </ul>
          )}
          {toGallerist?.cutEnabled && <CutStartsNote count={artists.length} />}
        </div>
      }
      warning={error || undefined}
      confirmLabel={
        target?.id === null && fromFirst
          ? `Remove from ${fromFirst}`
          : fromFirst
            ? one
              ? 'Move artist'
              : 'Move artists'
            : one
              ? 'Assign artist'
              : 'Assign artists'
      }
      busyLabel="Saving…"
      busy={busy}
      confirmDisabled={!target}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
