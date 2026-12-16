'use client'

import { useMemo, useState } from 'react'

import { ArtworkFilters, artistOptions } from '@/components/artwork/ArtworkFilters'
import { ArtworkGrid } from '@/components/artwork/ArtworkGrid'
import { ArrowLink } from '@/components/ui/ArrowLink'
import { EmptyState } from '@/components/ui/EmptyState'
import type { SelectOption } from '@/components/ui/SelectDropdown'
import { editionTypeLabel } from '@/lib/editions/salePriceLabel'
import type { GallerySelectionCard } from '@/lib/queries/getGallerySelection'

import styles from './prints.module.scss'

type Props = {
  /** The gallery's selection, already ordered. Small and complete, so the
   *  filters are a synchronous pass over this array — no server round-trip,
   *  no pagination, no loading state to cover. */
  selection: GallerySelectionCard[]
}

/** In the cards' own words, and only the editions on the page. */
const editionOptions = (selection: GallerySelectionCard[]): SelectOption[] => [
  { value: '', label: 'All editions' },
  ...(['limited', 'open'] as const)
    .filter((editionType) => selection.some((card) => card.sale.editionType === editionType))
    .map((editionType) => ({ value: editionType, label: editionTypeLabel({ editionType }) })),
]

/** The selection under Originals' filter bar, here Artist and Edition (owner, 2026-12-16). */
export const PrintsSelection = ({ selection }: Props) => {
  const [artist, setArtist] = useState('')
  const [edition, setEdition] = useState('')
  const artists = useMemo(() => artistOptions(selection), [selection])
  const editions = useMemo(() => editionOptions(selection), [selection])

  const visible = useMemo(
    () =>
      selection.filter(
        (card) =>
          (artist === '' || card.artistName === artist) &&
          (edition === '' || card.sale.editionType === edition),
      ),
    [selection, artist, edition],
  )

  // "See all prints by {artist}" (prints.md): their page, where every print of theirs is.
  const chosenHandler = artist
    ? selection.find((card) => card.artistName === artist)?.artistHandler
    : undefined

  return (
    <>
      <ArtworkFilters
        menus={[
          { label: 'Artist', options: artists, value: artist, onChange: setArtist },
          { label: 'Edition', options: editions, value: edition, onChange: setEdition },
        ]}
        count={visible.length === 1 ? '1 selected print' : `${visible.length} selected prints`}
      />
      {chosenHandler && (
        <ArrowLink href={`/artists/${chosenHandler}`} className={styles.artistLink}>
          See all prints by {artist}
        </ArrowLink>
      )}

      <div className={styles.results}>
        {visible.length === 0 ? (
          <EmptyState
            message="No prints match these filters."
            className={styles.emptyResults}
            squared
          />
        ) : (
          /* `fromPrints` and not the filtered list: the arrows on the artwork
             page walk the whole curated selection, so a work opened from a
             filtered grid still steps through every print rather than dead-
             ending at the edge of a filter the next page knows nothing about. */
          <ArtworkGrid artworks={visible} fromPrints showArtist showEdition />
        )}
      </div>
    </>
  )
}
