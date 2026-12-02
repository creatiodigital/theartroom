'use client'

import { useId, useState } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

import { firstNameOf, galleristAction } from './galleristsApi'
import styles from './Gallerists.module.scss'

const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * Deactivate gallerist (docs/gallerists G6, admin-gallerist-dialogs §5): exactly what happens,
 * then type the name to confirm (trimmed, any case). Red, since it ends someone's access.
 */
export function DeactivateGalleristModal({
  gallerist,
  artistNames,
  onDone,
  onClose,
}: {
  gallerist: { id: string; name: string }
  artistNames: string[]
  onDone: (message: string) => void
  onClose: () => void
}) {
  const fieldId = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const first = firstNameOf(gallerist.name)
  const matches = typed.trim().toLowerCase() === gallerist.name.trim().toLowerCase()
  const n = artistNames.length

  const confirm = async () => {
    setBusy(true)
    setError('')
    const failed = await galleristAction(gallerist.id, 'deactivate')
    if (failed) {
      setBusy(false)
      setError(failed)
      return
    }
    onDone(
      `${gallerist.name} is deactivated.${n > 0 ? ` ${n} ${n === 1 ? 'artist is' : 'artists are'} back with you.` : ''}`,
    )
  }

  return (
    <AdminConfirmModal
      title={`Deactivate ${gallerist.name}?`}
      message={
        <div className={styles.dialog}>
          <p>This is serious. Here’s exactly what happens, right away:</p>
          <ul className={styles.facts}>
            <li>
              <strong>{first}’s access is revoked</strong> and every session and impersonation
              they have open ends now.
            </li>
            <li>
              <strong>Their editing locks are released.</strong> Unsaved work on their side stays on
              their device only.
            </li>
            <li>
              {n === 0 ? (
                <strong>They manage no artists.</strong>
              ) : (
                <>
                  <strong>
                    {n === 1 ? 'Their artist moves' : `All ${n} of their artists move`} back to
                    you:
                  </strong>{' '}
                  {list(artistNames)}.
                </>
              )}
            </li>
            <li>
              <strong>Exhibitions stay as they are.</strong> Drafts stay drafts, nothing published
              is unpublished.
            </li>
            <li>
              <strong>Nothing is deleted.</strong> History and the audit log stay.
            </li>
            <li>
              <strong>Their own artist account</strong> stays active: they can sign in again as an
              artist. Disable it separately in Users if needed.
            </li>
          </ul>
          <div className={page.field}>
            <label htmlFor={fieldId} className={page.label}>
              Type <strong>{gallerist.name}</strong> to confirm
            </label>
            <input
              id={fieldId}
              className={page.input}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
            <p className={page.help}>Case doesn’t matter.</p>
          </div>
        </div>
      }
      warning={error || undefined}
      confirmLabel="Deactivate gallerist"
      busyLabel="Deactivating…"
      destructive
      busy={busy}
      confirmDisabled={!matches}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
