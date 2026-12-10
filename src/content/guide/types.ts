/**
 * The artist & gallerist guide (docs/artist-guide/README.md): one article per MDX file in this
 * folder, each exporting `meta` (the README's "front matter") next to its text.
 */

export type GuideGroup = 'getting-started' | 'editor' | 'finishing' | 'gallerist'

/** `all`: artists and gallerists; `gallerist`: the gallerist pages only. */
export type GuideAudience = 'all' | 'gallerist'

/** Who is reading: the studio's guide (`artist`) or the gallerist pages' (`gallerist`). */
export type GuideViewer = 'artist' | 'gallerist'

export type GuideArticleMeta = {
  /** The task in the artist's words: "Hanging works on a wall". */
  title: string
  group: GuideGroup
  audience: GuideAudience
  /** Its place in the guide (the README's article numbers). */
  order: number
  /** One line, for the index and search. */
  summary: string
  /** Reading time. */
  minutes: number
  /** Set whenever the article is checked against the app (YYYY-MM-DD). */
  reviewed: string
  /** Shown instead of "6 steps" (article 0: "Read this first"). */
  label?: string
  /** The index card's picture (a shot id, `shots.ts`). */
  thumb?: string
  /** The tool the article is about: its icon on the index card (`editorTools.ts`). */
  tool?: string
  /** The picture before the steps: a clip of the whole task (`clips.ts`), else a shot. */
  hero?: { clip?: string; shot?: string }
  /** The code this article describes, for the freshness check (GU5). */
  covers: string[]
}
