'use client'

import { useEffect, useId, useState } from 'react'
import { X } from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Button } from '@/components/ui/Button'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

import {
  fetchAssignChoices,
  inviteGallerist,
  lookupAccount,
  makeGallerist,
  type FoundAccount,
} from './galleristsApi'
import styles from './Gallerists.module.scss'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Invite a gallerist (docs/gallerists G6, admin-gallerist-dialogs §4): name and email; optionally
 * artists to assign right away. Someone new gets an email with a link to set their password. When
 * an account already has that email (an artist already in the gallery), there's no invite: the
 * dialog turns into Make gallerist, and that account is a gallerist at once, with the same login
 * and no email (owner, 2026-12-04).
 */
export function InviteGalleristModal({
  onDone,
  onClose,
}: {
  onDone: (message: string) => void
  onClose: () => void
}) {
  const ids = { name: useId(), lastName: useId(), email: useId(), add: useId() }
  const [name, setName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [found, setFound] = useState<FoundAccount | null>(null)
  const [artists, setArtists] = useState<{ id: string; name: string }[]>([])
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void fetchAssignChoices().then((loaded) => setArtists(loaded?.artists ?? []))
  }, [])

  const lookup = async () => {
    const value = email.trim()
    setFound(EMAIL_RE.test(value) ? await lookupAccount(value) : null)
  }

  const blocked =
    found &&
    (found.userType === 'admin' ||
      found.userType === 'superAdmin' ||
      found.galleristStatus === 'active' ||
      found.galleristStatus === 'invited' ||
      found.galleristStatus === 'deactivated')
  // Already in the gallery: made a gallerist now, never invited.
  const existing = found && !blocked ? found : null

  const confirm = async () => {
    const value = email.trim()
    if (!EMAIL_RE.test(value)) {
      setError('Enter a valid email address.')
      return
    }
    // Confirmed before the email field's lookup came back: look now, and show what will happen.
    if (!found) {
      const account = await lookupAccount(value)
      if (account) {
        setFound(account)
        return
      }
    }
    if (!found && (!name.trim() || !lastName.trim())) {
      setError('Enter the first and last name.')
      return
    }
    setBusy(true)
    setError('')
    if (existing) {
      const failed = await makeGallerist(
        existing.id,
        picked.map((a) => a.id),
      )
      if (failed) {
        setBusy(false)
        setError(failed)
        return
      }
      onDone(`${existing.name} ${existing.lastName} is now a gallerist.`)
      return
    }
    const failed = await inviteGallerist({
      name: name.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      linkAccountId: found?.id ?? null,
      artistIds: picked.map((a) => a.id),
    })
    if (failed) {
      setBusy(false)
      setError(failed)
      return
    }
    const who = found ? `${found.name} ${found.lastName}` : `${name.trim()} ${lastName.trim()}`
    onDone(`Invite sent to ${who}.`)
  }

  const available = artists.filter((a) => !picked.some((p) => p.id === a.id))

  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={existing ? 'Make a gallerist' : 'Invite a gallerist'}
      message={
        <div className={styles.dialog}>
          <p>
            {existing
              ? 'They’re already in the gallery: they become a gallerist now, with the same login. No invite, no email.'
              : 'They get an email with a link to set their password.'}{' '}
            As a gallerist they only see the artists you assign to them and the ones they add.
          </p>
          <div className={styles.pair}>
            <div className={page.field}>
              <label htmlFor={ids.name} className={page.label}>
                First name
              </label>
              <input
                id={ids.name}
                className={page.input}
                value={found ? found.name : name}
                disabled={!!found}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className={page.field}>
              <label htmlFor={ids.lastName} className={page.label}>
                Last name
              </label>
              <input
                id={ids.lastName}
                className={page.input}
                value={found ? found.lastName : lastName}
                disabled={!!found}
                onChange={(event) => setLastName(event.target.value)}
              />
            </div>
          </div>
          <div className={page.field}>
            <label htmlFor={ids.email} className={page.label}>
              Email
            </label>
            <input
              id={ids.email}
              type="email"
              autoComplete="off"
              className={page.input}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setFound(null)
              }}
              onBlur={() => void lookup()}
            />
          </div>
          {found && (
            <div className={styles.found}>
              <strong>Their own artist account</strong>
              <p className={styles.sub}>
                {blocked
                  ? found.galleristStatus === 'deactivated'
                    ? `${found.name} ${found.lastName} is a deactivated gallerist: reactivate them from the list instead.`
                    : found.galleristStatus
                      ? `${found.name} ${found.lastName} is already a gallerist.`
                      : 'This email belongs to an admin.'
                  : `${found.name} ${found.lastName} · ${found.email} (found by email). This account becomes a gallerist: the same login, nothing to accept.`}
              </p>
            </div>
          )}
          <div className={page.field}>
            <span className={page.label}>Assign artists now (optional)</span>
            {picked.length > 0 && (
              <div className={styles.chips}>
                {picked.map((a) => (
                  <span key={a.id} className={styles.chip}>
                    {a.name}
                    <Button
                      variant="bare"
                      font="dashboard"
                      className={styles.textLink}
                      aria-label={`Remove ${a.name}`}
                      onClick={() => setPicked((prev) => prev.filter((p) => p.id !== a.id))}
                    >
                      <X size={12} aria-hidden />
                    </Button>
                  </span>
                ))}
              </div>
            )}
            {available.length > 0 && (
              <AdminSelect
                id={ids.add}
                label="Add artist"
                hideLabel
                size="form"
                value=""
                onChange={(value) => {
                  const artist = available.find((a) => a.id === value)
                  if (artist) setPicked((prev) => [...prev, artist])
                }}
              >
                <option value="">Add artist…</option>
                {available.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </AdminSelect>
            )}
          </div>
        </div>
      }
      warning={error || undefined}
      confirmLabel={existing ? 'Make gallerist' : 'Send invite'}
      busyLabel={existing ? 'Saving…' : 'Sending…'}
      busy={busy}
      confirmDisabled={!!blocked}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
