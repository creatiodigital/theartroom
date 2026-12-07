import type { Permission } from './permissions'

/**
 * An exhibition's way to visitors (docs/gallerists G2, reshaped by the owner 2026-12-04:
 * docs/superpowers/specs/2026-12-04-studio-bake-ready-to-publish-design.md): Draft → Ready to
 * publish → Published, for every exhibition. Whoever prepares it in the studio (the artist, or
 * their gallerist viewing as them) bakes and checks it in Draft, then marks it ready; only the
 * admin publishes. THE one list of stages, their chips and the moves between them. Pure: client
 * code reads it too.
 *
 * "Published" is not a stored stage. `published` (on the site) is its own column, and publishing
 * moves the stage back to draft, so a live show is edited (and marked ready again) like any draft
 * while visitors keep the published version. What a list shows is `displayStage`.
 *
 * `submitted` and `in_production` (the first flow's) are no longer entered. They stay in the
 * schema's enum; a row still there reads as Ready to publish and moves like one.
 */

export const STAGES = ['draft', 'submitted', 'in_production', 'ready'] as const
export type Stage = (typeof STAGES)[number]

/** Ready to publish, and the first flow's two stages that now read as it. */
export const READY_STAGES: readonly Stage[] = ['ready', 'submitted', 'in_production']

/** `republish`: ready, and already live (its changes wait for "Update exhibition"). */
export type DisplayStage = 'draft' | 'ready' | 'republish' | 'published'

type Tone = 'outline' | 'info' | 'amber' | 'green'

/** The chips: Draft outline, Ready to publish / re-publish green, Published outline + the green
 *  dot. `meaning` is the gallerist's "What the stages mean". */
export const STAGE_CHIPS: Record<
  DisplayStage,
  { label: string; tone: Tone; dot?: boolean; meaning: string }
> = {
  draft: {
    label: 'Draft',
    tone: 'outline',
    meaning: 'Being prepared: edit it, bake it and check the baked room.',
  },
  ready: {
    label: 'Ready to publish',
    tone: 'green',
    meaning: 'Marked ready. The Art Room publishes it, or sends it back with a note. Locked.',
  },
  republish: {
    label: 'Ready to re-publish',
    tone: 'green',
    meaning: 'Live, with changes marked ready. The Art Room publishes them. Locked.',
  },
  published: {
    label: 'Published',
    tone: 'outline',
    dot: true,
    meaning: 'Live on the site. Only The Art Room publishes.',
  },
}

/** A stored stage's own name, for history (the audit log's "Draft → Ready to publish"). */
export const STAGE_NAMES: Record<Stage, string> = {
  draft: 'Draft',
  ready: 'Ready to publish',
  submitted: 'Submitted',
  in_production: 'In production',
}

export const isStage = (value: unknown): value is Stage =>
  typeof value === 'string' && (STAGES as readonly string[]).includes(value)

export const isReadyStage = (stage: string) =>
  isStage(stage) && (READY_STAGES as readonly string[]).includes(stage)

export function displayStage(exhibition: { stage: string; published: boolean }): DisplayStage {
  if (isReadyStage(exhibition.stage)) return exhibition.published ? 'republish' : 'ready'
  return exhibition.published ? 'published' : 'draft'
}

/** Locked for everyone but the admin: the artist AND their gallerist (decision 6). */
export const LOCKED_STAGES: ReadonlySet<Stage> = new Set(READY_STAGES)

export const isLockedStage = (stage: string) => isStage(stage) && LOCKED_STAGES.has(stage)

/** What a refused edit says. */
export const LOCKED_MESSAGE =
  'This exhibition is marked ready to publish, so it can’t be changed now. Move it back to draft to change it.'

export type StageMove = 'mark-ready' | 'back-to-draft' | 'send-back'

/** The moves: from where, to where, who (a permission of the matrix), and the note. */
export const STAGE_MOVES: Record<
  StageMove,
  {
    from: readonly Stage[]
    to: Stage
    permission: Permission
    note: 'required' | 'optional'
    label: string
  }
> = {
  'mark-ready': {
    from: ['draft'],
    to: 'ready',
    permission: 'exhibition.mark-ready',
    note: 'optional',
    label: 'Mark ready to publish',
  },
  // Whoever marked it (the artist or their gallerist) takes it back, before it's published.
  'back-to-draft': {
    from: READY_STAGES,
    to: 'draft',
    permission: 'exhibition.mark-ready',
    note: 'optional',
    label: 'Back to draft',
  },
  'send-back': {
    from: READY_STAGES,
    to: 'draft',
    permission: 'exhibition.review',
    note: 'required',
    label: 'Send back to draft',
  },
}

export const isStageMove = (value: unknown): value is StageMove =>
  typeof value === 'string' && value in STAGE_MOVES

/** The longest note or message (a few paragraphs). */
export const STAGE_NOTE_MAX = 2000

/** The first flow's moves: still in the trail and the notes of exhibitions that went through it. */
export type LegacyStageEventKind = 'submit' | 'approve' | 'ready' | 'back-to-production'

/** A stage event's kind: a move, or the admin's publish (which ends the round at draft). */
export type StageEventKind = StageMove | 'publish' | LegacyStageEventKind
