import type { Permission } from './permissions'

/**
 * An exhibition's way to visitors (docs/gallerists G2, Main.dc.html "Exhibition stages"):
 * draft → submitted → in production → ready → published. THE one list of stages, their chips and
 * the moves between them. Pure: client code reads it too.
 *
 * "Published" is not a stored stage. `published` (on the site) is its own column, and publishing
 * moves the stage back to draft, so a live show is edited (and resubmitted) like any draft while
 * visitors keep the published version. What a list shows is `displayStage`.
 */

export const STAGES = ['draft', 'submitted', 'in_production', 'ready'] as const
export type Stage = (typeof STAGES)[number]

export type DisplayStage = Stage | 'published'

type Tone = 'outline' | 'info' | 'amber' | 'green'

/** The chips (Main.dc.html: Draft outline, Submitted info blue, In production amber, Ready green,
 *  Published outline + the green dot). `meaning` is the gallerist's "What the stages mean". */
export const STAGE_CHIPS: Record<
  DisplayStage,
  { label: string; tone: Tone; dot?: boolean; meaning: string }
> = {
  draft: { label: 'Draft', tone: 'outline', meaning: 'You and your artist are working on it.' },
  submitted: {
    label: 'Submitted',
    tone: 'info',
    meaning: 'The Art Room is reviewing it. Locked.',
  },
  in_production: {
    label: 'In production',
    tone: 'amber',
    meaning: 'The Art Room is finishing the 3D room. Locked.',
  },
  ready: { label: 'Ready', tone: 'green', meaning: 'Done. The Art Room publishes it.' },
  published: {
    label: 'Published',
    tone: 'outline',
    dot: true,
    meaning: 'Live on the site. Only The Art Room publishes.',
  },
}

export const isStage = (value: unknown): value is Stage =>
  typeof value === 'string' && (STAGES as readonly string[]).includes(value)

export function displayStage(exhibition: { stage: string; published: boolean }): DisplayStage {
  if (isStage(exhibition.stage) && exhibition.stage !== 'draft') return exhibition.stage
  return exhibition.published ? 'published' : 'draft'
}

/**
 * Locked for everyone but the admin: the gallerist AND the artist (decision 6). Ready too: the
 * production work is done and an edit would undo it (conservative; README, Questions).
 */
export const LOCKED_STAGES: ReadonlySet<Stage> = new Set(['submitted', 'in_production', 'ready'])

export const isLockedStage = (stage: string) => isStage(stage) && LOCKED_STAGES.has(stage)

/** What a refused edit says. */
export const LOCKED_MESSAGE =
  'This exhibition is with The Art Room for review and production, so it can’t be changed now. It opens again if it’s sent back to draft.'

export type StageMove = 'submit' | 'approve' | 'send-back' | 'ready' | 'back-to-production'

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
  submit: {
    from: ['draft'],
    to: 'submitted',
    permission: 'exhibition.submit',
    note: 'optional',
    label: 'Submit for review',
  },
  approve: {
    from: ['submitted'],
    to: 'in_production',
    permission: 'exhibition.review',
    note: 'optional',
    label: 'Approve for production',
  },
  'send-back': {
    from: ['submitted', 'in_production', 'ready'],
    to: 'draft',
    permission: 'exhibition.review',
    note: 'required',
    label: 'Send back to draft',
  },
  ready: {
    from: ['in_production'],
    to: 'ready',
    permission: 'exhibition.review',
    note: 'optional',
    label: 'Mark ready',
  },
  'back-to-production': {
    from: ['ready'],
    to: 'in_production',
    permission: 'exhibition.review',
    note: 'optional',
    label: 'Back to production',
  },
}

export const isStageMove = (value: unknown): value is StageMove =>
  typeof value === 'string' && value in STAGE_MOVES

/** The longest note or message (a few paragraphs). */
export const STAGE_NOTE_MAX = 2000

/** A stage event's kind: a move, or the admin's publish (which ends the round at draft). */
export type StageEventKind = StageMove | 'publish'
