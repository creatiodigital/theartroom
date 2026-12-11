import { sanitizeLine } from '@/utils/sanitizeLine'

/**
 * A newsletter issue's content (docs/newsletter N5): an ordered list of blocks, stored as JSON on
 * the issue. Pure, so the editor and the server share it.
 *
 * Exhibitions, works and artists are stored as ids and read from the site while the issue is a
 * draft. When it is sent, what they said then is kept on the block (`sent`), so the email's page
 * never changes afterwards, even if the work is renamed or removed.
 */

export type ExhibitionFacts = {
  title: string
  artist: string
  /** "December 1, 2026 – January 15, 2027"; null without dates. */
  dates: string | null
  imageUrl: string | null
  /** The site's own path. */
  href: string
}
export type WorkFacts = { id: string; title: string; imageUrl: string; href: string }
export type ArtistFacts = {
  name: string
  /** The start of their biography, as plain text; empty without one. */
  line: string
  imageUrl: string | null
  href: string
}

export type NewsletterBlock = { id: string } & (
  | { type: 'heading'; text: string }
  | { type: 'text'; html: string }
  | { type: 'exhibition'; exhibitionId: string; sent?: ExhibitionFacts }
  | { type: 'works'; exhibitionId: string; artworkIds: string[]; sent?: WorkFacts[] }
  | { type: 'artist'; artistId: string; sent?: ArtistFacts }
  | { type: 'image'; url: string; caption: string }
  | { type: 'button'; label: string; href: string }
  | { type: 'divider' }
)
export type BlockType = NewsletterBlock['type']

/** Started from a new exhibition or a new artist (docs/newsletter N5), or blank. */
export const STARTED_FROM = {
  exhibition: 'New exhibition',
  artist: 'New artist',
  blank: 'Blank',
} as const
export type StartedFrom = keyof typeof STARTED_FROM
export const isStartedFrom = (value: unknown): value is StartedFrom =>
  typeof value === 'string' && Object.keys(STARTED_FROM).includes(value)

export const MAX_WORKS = 3
export const MAX_BLOCKS = 40
export const SUBJECT_MAX = 150
export const PREHEADER_MAX = 150
export const HEADING_MAX = 150
export const CAPTION_MAX = 200
export const BUTTON_LABEL_MAX = 60
const HTML_MAX = 10_000
const URL_MAX = 500

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)

const line = (value: unknown, max: number) =>
  typeof value === 'string' ? sanitizeLine(value).slice(0, max) : ''

/**
 * A link somebody typed, as it goes out: a web address, an email, or a page of the site ("/prints").
 * Empty for anything else (javascript:, data:…), so it can never reach an email.
 */
export function cleanHref(value: unknown): string {
  const text = line(value, URL_MAX)
  if (!text) return ''
  if (text.startsWith('/') && !text.startsWith('//')) return text
  const typed = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(typed)
    if (url.protocol === 'mailto:') return url.href
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : ''
  } catch {
    return ''
  }
}

const httpsUrl = (value: unknown): string => {
  const href = cleanHref(value)
  return href.startsWith('https://') ? href : ''
}

const readBlock = (value: unknown): NewsletterBlock | null => {
  if (typeof value !== 'object' || value === null) return null
  const block = value as Record<string, unknown>
  if (!isId(block.id)) return null
  const id = block.id
  switch (block.type) {
    case 'heading':
      return { id, type: 'heading', text: line(block.text, HEADING_MAX) }
    case 'text':
      return {
        id,
        type: 'text',
        html: typeof block.html === 'string' ? block.html.slice(0, HTML_MAX) : '',
      }
    case 'exhibition':
      return {
        id,
        type: 'exhibition',
        exhibitionId: isId(block.exhibitionId) ? block.exhibitionId : '',
      }
    case 'works':
      return {
        id,
        type: 'works',
        exhibitionId: isId(block.exhibitionId) ? block.exhibitionId : '',
        artworkIds: Array.isArray(block.artworkIds)
          ? [...new Set(block.artworkIds.filter(isId))].slice(0, MAX_WORKS)
          : [],
      }
    case 'artist':
      return { id, type: 'artist', artistId: isId(block.artistId) ? block.artistId : '' }
    case 'image':
      return {
        id,
        type: 'image',
        url: httpsUrl(block.url),
        caption: line(block.caption, CAPTION_MAX),
      }
    case 'button':
      return {
        id,
        type: 'button',
        label: line(block.label, BUTTON_LABEL_MAX),
        // Kept as typed while it is a draft; cleaned when it is drawn.
        href: line(block.href, URL_MAX),
      }
    case 'divider':
      return { id, type: 'divider' }
    default:
      return null
  }
}

/** The blocks of a save, from a browser: anything that isn't one is left out. `sent` is never taken. */
export function parseBlocks(value: unknown): NewsletterBlock[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_BLOCKS).flatMap((block) => readBlock(block) ?? [])
}

/** The blocks as our own database has them, with what was sent. */
export const storedBlocks = (value: unknown): NewsletterBlock[] =>
  Array.isArray(value) ? (value as NewsletterBlock[]) : []
