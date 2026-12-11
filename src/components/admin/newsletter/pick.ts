import type { PickableArtist, PickableExhibition } from '@/lib/newsletter/issueContent'

/** What an issue can be about, read from the site (lib/newsletter/issueContent). */
export type PickContent = { exhibitions: PickableExhibition[]; artists: PickableArtist[] }

export type PickKind = 'exhibition' | 'artist'

export const PICK_WORDS = {
  exhibition: {
    label: 'Exhibition',
    title: 'Choose an exhibition',
    none: 'No published exhibitions yet.',
  },
  artist: { label: 'Artist', title: 'Choose an artist', none: 'No published artists yet.' },
} as const

export const optionsFor = (kind: PickKind, content: PickContent) =>
  kind === 'exhibition'
    ? content.exhibitions.map(({ id, title, artist }) => ({ id, label: `${title} · ${artist}` }))
    : content.artists.map(({ id, name }) => ({ id, label: name }))
