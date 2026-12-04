'use client'

import { useState } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import type { GalleristArtistCard } from '@/lib/gallerists/overview'

import { openAs } from './openAs'

/**
 * "New exhibition" on her pages (docs/gallerists G1): for which artist? Then the studio's own
 * New exhibition dialog, as that artist (?new=exhibition), so an exhibition is made one way only.
 */
export function NewExhibitionModal({
  artists,
  onClose,
}: {
  artists: GalleristArtistCard[]
  onClose: () => void
}) {
  const [artistId, setArtistId] = useState(artists[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const confirm = async () => {
    const artist = artists.find((a) => a.id === artistId)
    if (!artist) return
    setBusy(true)
    setError('')
    const ok = await openAs(artist.isSelf ? null : artist.id, '/dashboard?new=exhibition')
    if (!ok) {
      setBusy(false)
      setError('Couldn’t open the studio. Refresh the page and try again.')
    }
  }

  return (
    <AdminConfirmModal
      icon={null}
      title="New exhibition"
      message={
        <AdminSelect label="For which artist?" size="form" value={artistId} onChange={setArtistId}>
          {artists.map((artist) => (
            <option key={artist.id} value={artist.id}>
              {`${artist.name} ${artist.lastName}`.trim()}
              {artist.isSelf ? ' (you)' : ''}
            </option>
          ))}
        </AdminSelect>
      }
      warning={error || undefined}
      confirmLabel="Continue"
      busyLabel="Opening…"
      busy={busy}
      confirmDisabled={!artistId}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  )
}
