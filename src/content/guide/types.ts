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
  /**
   * The editor's Help (GU3), by what the person used last: a few one-line tips for the Help panel
   * (`**bold**` for control names, as in the steps) and the step a panel's **?** opens. Topics no
   * article covers yet fall back to `editor`, and their panels get no **?**.
   */
  help?: Partial<Record<GuideHelpTopic, GuideHelpEntry>>
}

/**
 * What the editor's Help can explain: the 3D editor in general, the Hanging tool, a tool panel,
 * the Artwork panel, or the wall view.
 */
export const GUIDE_HELP_TOPICS = [
  'editor',
  'hanging',
  'wall',
  'lighting',
  'walls',
  'windows',
  'floor',
  'benches',
  'panels',
  'sound',
  'view',
  'bake',
  'artwork',
] as const

export type GuideHelpTopic = (typeof GUIDE_HELP_TOPICS)[number]

export type GuideHelpEntry = {
  /** The step a **?** opens (its title); the article's top when left out. */
  step?: string
  /** The Help panel's tips, one line each. */
  tips?: string[]
  /** `false`: no clip in this topic's Help, when the article's clip shows another of its tasks. */
  clip?: false
}

/** A picture the editor shows from the guide (`public/guide/…`, with its `?v=`). */
export type GuidePicture = { src: string; width: number; height: number; alt: string }

/** One topic, as the editor gets it from the server (`help.ts`). */
export type EditorHelpTopic = {
  /** The article's title, for "…, step by step". */
  article: string
  /** The article, at the topic's step. */
  href: string
  tips: string[]
  /** The article's clip, if it has one. */
  clip?: GuidePicture & { poster: string; label: string }
}

/** Everything the editor's Help needs, small and serializable: no article code reaches the editor. */
export type EditorHelp = {
  /** The guide's home for this person (the studio's or the gallerist pages'). */
  home: string
  topics: Partial<Record<GuideHelpTopic, EditorHelpTopic>>
  /** The first-visit card's three pictures: walking, a dashed wall, the draft room. */
  firstVisit: { walk?: GuidePicture; hang?: GuidePicture; draft?: GuidePicture }
}
