'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { Eye } from '@phosphor-icons/react'

import { EditingBadge, useEditingBadges } from '@/components/gallerist/locks'
import { initialsOf } from '@/components/admin/ui/initials'
import { Button } from '@/components/ui/Button'
import type { GalleristArtistCard } from '@/lib/gallerists/overview'

import { openAs } from './openAs'
import { GALLERIST_EXHIBITIONS } from './shell/galleristNav'

import homeStyles from '@/components/dashboard/Home.module.scss'
import styles from './Gallerist.module.scss'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/**
 * "My artists" (gallerist-home.dc.html): each artist they manage (Open = their exhibitions here,
 * View as = their studio as them). No card of their own (owner, 2026-12-04): their own studio is
 * the "My artist studio" switch.
 */
export function ArtistCards({
  artists,
  onError,
}: {
  artists: GalleristArtistCard[]
  onError: (message: string) => void
}) {
  const [opening, setOpening] = useState<string | null>(null)
  // docs/gallerists G3: "Eduardo is editing" on a profile someone else has open.
  const editing = useEditingBadges(
    'artist',
    artists.map((a) => a.id),
  )

  const viewAs = async (artist: GalleristArtistCard) => {
    setOpening(artist.id)
    const ok = await openAs(artist.id, '/dashboard')
    if (!ok) {
      setOpening(null)
      onError(`Couldn’t open ${artist.name}’s studio. Refresh the page and try again.`)
    }
  }

  return (
    <ul className={styles.cards}>
      {artists.map((artist) => {
        const fullName = `${artist.name} ${artist.lastName}`.trim()
        return (
          <li key={artist.id} className={styles.card}>
            <div className={styles.cardHead}>
              {artist.profileImageUrl ? (
                <Image
                  src={artist.profileImageUrl}
                  alt=""
                  width={44}
                  height={44}
                  sizes="44px"
                  unoptimized
                  className={styles.avatar}
                />
              ) : (
                <span aria-hidden className={styles.avatar}>
                  {initialsOf(fullName)}
                </span>
              )}
              <span className={styles.cardWho}>
                <span className={styles.cardName}>{fullName}</span>
                <EditingBadge holder={editing[artist.id]} />
              </span>
            </div>
            <span className={styles.cardMeta}>
              {plural(artist.artworkCount, 'artwork')} ·{' '}
              {plural(artist.exhibitionCount, 'exhibition')}
            </span>
            <div className={styles.cardActions}>
              <Link
                href={`${GALLERIST_EXHIBITIONS}?artist=${artist.id}`}
                className={homeStyles.edit3d}
                aria-label={`Open ${fullName}’s exhibitions`}
              >
                Open
              </Link>
              <Button
                variant="bare"
                font="dashboard"
                className={homeStyles.edit3d}
                aria-label={`View the studio as ${fullName}`}
                disabled={opening !== null}
                onClick={() => void viewAs(artist)}
              >
                <Eye size={16} weight="light" aria-hidden />
                {opening === artist.id ? 'Opening…' : `View as ${artist.name}`}
              </Button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
