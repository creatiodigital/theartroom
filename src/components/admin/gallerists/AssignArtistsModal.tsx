'use client'

import { useEffect, useMemo, useState } from 'react'

import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { SearchField } from '@/components/admin/ui/SearchField'

import { CutStartsNote } from './CutEditing'
import { fetchAssignChoices, firstNameOf, setManagedBy } from './galleristsApi'
import styles from './Gallerists.module.scss'

type Choice = { id: string; name: string; artworks: number; exhibitions: number }

const counts = (c: Choice) =>
  `${c.artworks} ${c.artworks === 1 ? 'artwork' : 'artworks'} · ${c.exhibitions} ${c.exhibitions === 1 ? 'exhibition' : 'exhibitions'}`

/**
 * Assign artists to Maria (docs/gallerists G6, admin-gallerist-dialogs §2): the artists The Art
 * Room manages, with a search; another gallerist's artists are moved from that gallerist's page.
 */
export function AssignArtistsModal({
  gallerist,
  onDone,
  onClose,
}: {
  gallerist: { id: string; name: string; cutEnabled: boolean }
  onDone: (message: string) => void
  onClose: () => void
}) {
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const first = firstNameOf(gallerist.name)

  useEffect(() => {
    void fetchAssignChoices().then((loaded) => {
      if (loaded) setChoices(loaded.artists)
      else setError('Couldn’t load the artists.')
    })
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (choices ?? []).filter((c) => !q || c.name.toLowerCase().includes(q))
  }, [choices, query])

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const confirm = async () => {
    setBusy(true)
    setError('')
    const failed = await setManagedBy([...picked], gallerist.id)
    if (failed) {
      setBusy(false)
      setError(failed)
      return
    }
    onDone(
      `${picked.size} ${picked.size === 1 ? 'artist' : 'artists'} assigned to ${gallerist.name}.`,
    )
  }

  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={`Assign artists to ${gallerist.name}`}
      message={
        <div className={styles.dialog}>
          <p>
            Artists managed by you. Artists another gallerist manages aren’t listed here: move them
            from that gallerist’s page.
          </p>
          {/* Its own row: in the dialog's column its flex basis would be a height. */}
          <div className={styles.searchRow}>
            <SearchField
              label="Search artists"
              placeholder="Search artists"
              value={query}
              onChange={setQuery}
            />
          </div>
          {choices === null ? (
            <p className={styles.sub}>Loading…</p>
          ) : shown.length === 0 ? (
            <p className={styles.sub}>
              {choices.length === 0
                ? 'Every artist already has a gallerist.'
                : 'No artist matches.'}
            </p>
          ) : (
            <ul className={styles.choices}>
              {shown.map((c) => (
                <li key={c.id} className={styles.choice}>
                  <AdminCheckbox
                    id={`assign-${c.id}`}
                    label={c.name}
                    description={counts(c)}
                    checked={picked.has(c.id)}
                    onChange={(on) => toggle(c.id, on)}
                  />
                </li>
              ))}
            </ul>
          )}
          {gallerist.cutEnabled && <CutStartsNote count={picked.size || 2} />}
          <p className={styles.sub}>
            {first} sees them on the dashboard right away, marked “New”. Each change goes to the
            audit log.
          </p>
        </div>
      }
      warning={error || undefined}
      confirmLabel={
        picked.size === 0
          ? 'Assign artists'
          : `Assign ${picked.size} ${picked.size === 1 ? 'artist' : 'artists'}`
      }
      busyLabel="Assigning…"
      busy={busy}
      confirmDisabled={picked.size === 0}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
