'use client'

import { useId, useMemo, useState } from 'react'
import { Check } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { SelectDropdown, type SelectOption } from '@/components/ui/SelectDropdown'
import type { OriginalCard } from '@/lib/uniqueSales/publicOriginal'

import { OriginalWork } from './OriginalWork'
import styles from './originalsPage.module.scss'

/** Artists by last name, as on Prints. Only who and what is on the page is ever offered. */
const artistOptions = (originals: OriginalCard[]): SelectOption[] => {
  const lastNames = new Map(originals.map((card) => [card.artistName, card.artistLastName]))
  const names = [...lastNames.keys()].sort(
    (a, b) => lastNames.get(a)!.localeCompare(lastNames.get(b)!) || a.localeCompare(b),
  )
  return [
    { value: '', label: 'All artists' },
    ...names.map((name) => ({ value: name, label: name })),
  ]
}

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
      <div className={styles.filters}>
        <SelectDropdown
          options={artists}
          value={artist}
          onChange={setArtist}
          variant="field"
          inlineLabel="Artist"
          className={styles.menu}
        />
        <SelectDropdown
          options={media}
          value={medium}
          onChange={setMedium}
          variant="field"
          inlineLabel="Medium"
          className={styles.menu}
        />
        <Button
          variant="bare"
          role="checkbox"
          aria-checked={availableOnly}
          className={styles.check}
          onClick={() => setAvailableOnly((on) => !on)}
        >
          <span className={styles.box} aria-hidden>
            {availableOnly && <Check size={14} weight="bold" />}
          </span>
          Available only
        </Button>
        {/* Not shown, read out when a filter changes it, as on Prints. */}
        <p className="sr-only" aria-live="polite">
          {visible.length === 1 ? '1 original' : `${visible.length} originals`}
        </p>
      </div>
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
