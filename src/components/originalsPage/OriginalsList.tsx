'use client'

import { useId, useMemo, useState } from 'react'

import { ArtworkFilters, artistOptions } from '@/components/artwork/ArtworkFilters'
import { EmptyState } from '@/components/ui/EmptyState'
import type { SelectOption } from '@/components/ui/SelectDropdown'
import type { OriginalCard } from '@/lib/uniqueSales/publicOriginal'

import { OriginalWork } from './OriginalWork'
import styles from './originalsPage.module.scss'

/** Only what is on the page is ever offered. */
const mediumOptions = (originals: OriginalCard[]): SelectOption[] => {
  const media = new Set(originals.flatMap(({ medium }) => (medium ? [medium] : [])))
  return [
    { value: '', label: 'All media' },
    ...[...media].sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, label: name })),
  ]
}

/**
 * Featured originals (board CollectOriginals): the Artist, Medium and Available only filters over
 * every approved piece. No Buy original / Inquire to buy filter until Buy original exists (phase 5), and no
 * visible count (owner, 2026-11-12).
 */
export const OriginalsList = ({ originals }: { originals: OriginalCard[] }) => {
  const [artist, setArtist] = useState('')
  const [medium, setMedium] = useState('')
  const [availableOnly, setAvailableOnly] = useState(false)
  const headingId = useId()
  const artists = useMemo(() => artistOptions(originals), [originals])
  const media = useMemo(() => mediumOptions(originals), [originals])

  const visible = originals.filter(
    (card) =>
      (artist === '' || card.artistName === artist) &&
      (medium === '' || card.medium === medium) &&
      (!availableOnly || card.status === 'available'),
  )

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>
        Featured originals
      </h2>
      <ArtworkFilters
        menus={[
          { label: 'Artist', options: artists, value: artist, onChange: setArtist },
          { label: 'Medium', options: media, value: medium, onChange: setMedium },
        ]}
        checkbox={{ label: 'Available only', checked: availableOnly, onChange: setAvailableOnly }}
        count={visible.length === 1 ? '1 original' : `${visible.length} originals`}
      />
      {visible.length === 0 ? (
        <EmptyState
          message="No originals match these filters."
          className={styles.noMatch}
          squared
        />
      ) : (
        <div className={styles.grid}>
          {visible.map((card) => (
            <OriginalWork key={card.id} card={card} />
          ))}
        </div>
      )}
    </section>
  )
}
