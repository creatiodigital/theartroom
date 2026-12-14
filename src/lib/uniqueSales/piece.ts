/**
 * "Sell as unique piece" (docs/unique-sales UQ4), pure and client-safe: what a piece is asked, how
 * the answers are stored, and the steps before it can be sent for approval. The editor's checklist
 * and the server's check are the same code.
 */

import { needsPackingApproval } from './packing'

/** A still image of a painting or a drawing, or an Object. Never text, sound or video. */
export const canBeUnique = (artworkType: string | null | undefined): boolean =>
  artworkType === 'image' || artworkType === 'object'

export type UniqueReview = 'draft' | 'submitted' | 'changes_requested' | 'approved'

/** For sale to the public: switched on and approved by The Art Room. */
export const isOriginalOnSale = (piece: {
  uniqueEnabled?: boolean | null
  uniqueReview?: string | null
}): boolean => piece.uniqueEnabled === true && piece.uniqueReview === 'approved'

export type UniqueStatus = {
  label: string
  tone: 'gray' | 'amber' | 'info' | 'red' | 'green'
}

/** Where the piece stands: "Draft, not on sale", "Waiting for approval", "On sale", "Not available", "Sold". */
export function uniqueStatusOf(piece: {
  enabled: boolean
  review: UniqueReview
  /** "available" | "unavailable" | "reserved" | "sold". */
  status: string
}): UniqueStatus {
  if (piece.status === 'sold') return { label: 'Sold', tone: 'gray' }
  if (piece.status === 'reserved') return { label: 'Reserved', tone: 'amber' }
  if (!piece.enabled) return { label: 'Draft, not on sale', tone: 'gray' }
  switch (piece.review) {
    case 'approved':
      return piece.status === 'unavailable'
        ? { label: 'Not available', tone: 'gray' }
        : { label: 'On sale', tone: 'green' }
    case 'submitted':
      return { label: 'Waiting for approval', tone: 'info' }
    case 'changes_requested':
      return { label: 'Changes requested, not on sale', tone: 'red' }
    case 'draft':
      return { label: 'Draft, not on sale', tone: 'gray' }
  }
}

// ── The price ─────────────────────────────────────────────────────────────

/**
 * Why nobody changes the price now, The Art Room included (owner, 2026-12-14): from the moment a
 * buyer's money is on hold (Reserved) to the end of the sale. Null when it may change.
 */
export const priceLockReason = (status: string): string | null => {
  if (status === 'reserved') {
    return 'Someone is buying this piece. Its price can’t change until the sale is finished or canceled.'
  }
  return status === 'sold' ? 'This piece is sold, so its price can’t change.' : null
}

/** €20,000,000: far above any piece here, there to catch extra zeros (and what the column holds). */
const MAX_PRICE_CENTS = 2_000_000_000
export const INVALID_PRICE = 'Enter the price in euros, for example 1450.'

export const isValidPriceCents = (cents: unknown): cents is number =>
  typeof cents === 'number' && Number.isInteger(cents) && cents > 0 && cents <= MAX_PRICE_CENTS

/**
 * A price as people type it, in cents: "1450", "1,450", "1.450", "1450.50", "1.450,50". A separator
 * before three digits groups thousands, before one or two it's the decimals. null when it isn't one.
 */
export function parsePriceCents(input: string): number | null {
  const text = input.replace(/[€\s]/g, '')
  const match = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)(?:[.,](\d{1,2}))?$/.exec(text)
  if (!match) return null
  const cents =
    Number(match[1].replace(/[.,]/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return isValidPriceCents(cents) ? cents : null
}

// ── Packing ───────────────────────────────────────────────────────────────

/** How it travels: sets how much the packing adds to size and weight. */
export const PACKING_TYPES = [
  { id: 'works_on_paper', label: 'Works on paper' },
  { id: 'unframed_canvas', label: 'Unframed canvas' },
  { id: 'framed', label: 'Framed, no glass' },
  { id: 'framed_glazed', label: 'Framed, with glass or acrylic' },
  { id: 'sculpture', label: 'Sculpture or object' },
] as const
export type PackingType = (typeof PACKING_TYPES)[number]['id']
export const isPackingType = (value: unknown): value is PackingType =>
  PACKING_TYPES.some(({ id }) => id === value)

// ── Display and care ──────────────────────────────────────────────────────

export type CareOption = {
  id: string
  label: string
  /** Chosen, it needs a short note: the note's label. */
  note?: string
}
export type CareQuestion = { id: string; title: string; options: readonly CareOption[] }

const QUESTIONS = {
  display: {
    id: 'display',
    title: 'How is it displayed?',
    options: [
      { id: 'ready_to_hang', label: 'Ready to hang' },
      { id: 'needs_frame', label: 'Needs a frame' },
      { id: 'stands_alone', label: 'Stands on its own' },
      { id: 'needs_pedestal', label: 'Needs a pedestal or plinth' },
      { id: 'needs_shelf', label: 'Needs a shelf or table' },
      { id: 'wall_mounted', label: 'Wall-mounted, fixings included' },
      { id: 'display_other', label: 'Other', note: 'How is it displayed?' },
    ],
  },
  hang: {
    id: 'hang',
    title: 'How does it hang?',
    options: [
      { id: 'hang_wire', label: 'Wire' },
      { id: 'hang_d_rings', label: 'D-rings' },
      { id: 'hang_hook', label: 'Hook on the back' },
      { id: 'hang_none', label: 'Nothing yet' },
    ],
  },
  assembly: {
    id: 'assembly',
    title: 'Does it need assembly?',
    options: [
      { id: 'assembly_none', label: 'No assembly' },
      { id: 'assembly_yes', label: 'Yes', note: 'How is it put together?' },
    ],
  },
  place: {
    id: 'place',
    title: 'Where can it live?',
    options: [
      { id: 'indoor_only', label: 'Indoors only' },
      { id: 'outdoor_ok', label: 'Can be outdoors' },
      { id: 'no_direct_sun', label: 'Away from direct sunlight' },
      { id: 'no_humidity', label: 'Away from humidity or heat' },
    ],
  },
  fragile: {
    id: 'fragile',
    title: 'Is anything fragile?',
    options: [
      { id: 'fragile_none', label: 'Nothing fragile' },
      { id: 'fragile_yes', label: 'Yes', note: 'Which part?' },
    ],
  },
  finish: {
    id: 'finish',
    title: 'Surface finish',
    options: [
      { id: 'matte', label: 'Matte' },
      { id: 'satin', label: 'Satin' },
      { id: 'gloss', label: 'Gloss' },
      { id: 'varnished', label: 'Varnished' },
    ],
  },
  framing: {
    id: 'framing',
    title: 'Frame and glass',
    options: [
      { id: 'unframed', label: 'Unframed' },
      { id: 'framed', label: 'Framed', note: 'The frame’s material and color' },
      { id: 'glass', label: 'Glass' },
      { id: 'acrylic', label: 'Acrylic' },
      { id: 'anti_reflective', label: 'Anti-reflective' },
    ],
  },
  edges: {
    id: 'edges',
    title: 'Edges of the canvas',
    options: [
      { id: 'edges_painted', label: 'Painted' },
      { id: 'edges_unpainted', label: 'Unpainted' },
      { id: 'edges_not_canvas', label: 'Not a canvas' },
    ],
  },
  signature: {
    id: 'signature',
    // Never only "Signature": that is the artist's own, uploaded in Profile for certificates.
    title: 'Where it’s signed',
    options: [
      { id: 'signed_front', label: 'Front' },
      { id: 'signed_back', label: 'Back' },
      { id: 'signed_certificate', label: 'Certificate only' },
    ],
  },
} as const satisfies Record<string, CareQuestion>

/** The line of the answers that says where the piece is signed (`careLines`). */
export const SIGNED_TITLE = QUESTIONS.signature.title

/**
 * Any marks: the last question. Both answers need a note, in a column of its own (`conditionNote`):
 * the insurer pays for no damage that was there before, so it's written down either way (UQ8).
 */
export const CONDITIONS = [
  { id: 'condition_clean', label: 'No marks or flaws', note: 'Describe its condition' },
  { id: 'condition_marks', label: 'There are marks or flaws', note: 'Which marks, and where?' },
] as const
export type Condition = (typeof CONDITIONS)[number]['id']

/** "How to care for it": a note with no chip. */
export const CARE_NOTE = 'care'
export const NOTE_LIMIT = 500

/** One answer of each of these sets at most; the other questions take several. */
const EXCLUSIVE: readonly (readonly string[])[] = [
  QUESTIONS.display.options.map(({ id }) => id),
  QUESTIONS.hang.options.map(({ id }) => id),
  QUESTIONS.assembly.options.map(({ id }) => id),
  QUESTIONS.fragile.options.map(({ id }) => id),
  QUESTIONS.edges.options.map(({ id }) => id),
  ['indoor_only', 'outdoor_ok'],
  ['matte', 'satin', 'gloss'],
  ['unframed', 'framed'],
  ['unframed', 'glass'],
  ['unframed', 'acrylic'],
  ['unframed', 'anti_reflective'],
  ['glass', 'acrylic'],
  ['signed_certificate', 'signed_front'],
  ['signed_certificate', 'signed_back'],
]

/** Press a chip: on (taking off what contradicts it) or off. */
export function toggleAnswer(chosen: readonly string[], id: string): string[] {
  if (chosen.includes(id)) return chosen.filter((other) => other !== id)
  const out = new Set(EXCLUSIVE.filter((set) => set.includes(id)).flat())
  return [...chosen.filter((other) => !out.has(other)), id]
}

const WALL_DISPLAY = ['ready_to_hang', 'needs_frame', 'wall_mounted', 'display_other']
const VOLUME_DISPLAY = [
  'stands_alone',
  'needs_pedestal',
  'needs_shelf',
  'ready_to_hang',
  'wall_mounted',
  'display_other',
]

/**
 * What this piece is asked: a sculpture isn't asked about canvas edges, a drawing isn't offered a
 * pedestal. Also what its page shows (UQ6).
 */
export function questionsFor({
  artworkType,
  packingType,
  chosen,
}: {
  artworkType: string
  packingType: PackingType | null
  chosen: readonly string[]
}): CareQuestion[] {
  const volume = packingType === 'sculpture' || (packingType === null && artworkType === 'object')
  const display = volume ? VOLUME_DISPLAY : WALL_DISPLAY
  const onWall = chosen.includes('ready_to_hang') || chosen.includes('wall_mounted')
  const canvas = packingType === 'unframed_canvas' || packingType === 'framed'
  const questions: (CareQuestion | false)[] = [
    {
      ...QUESTIONS.display,
      options: display.flatMap((id) => QUESTIONS.display.options.filter((o) => o.id === id)),
    },
    (!volume || onWall) && QUESTIONS.hang,
    QUESTIONS.assembly,
    QUESTIONS.place,
    QUESTIONS.fragile,
    QUESTIONS.finish,
    !volume && QUESTIONS.framing,
    canvas && QUESTIONS.edges,
    QUESTIONS.signature,
  ]
  return questions.filter((question): question is CareQuestion => question !== false)
}

// ── How the answers are stored ────────────────────────────────────────────

export type CareAnswers = {
  chosen: string[]
  /** By the id of the answer they belong to, plus `care`. */
  notes: Record<string, string>
}

const OPTIONS: readonly CareOption[] = Object.values(QUESTIONS).flatMap(
  (question): readonly CareOption[] => question.options,
)
const CONDITION_IDS: readonly string[] = CONDITIONS.map(({ id }) => id)
export const isCareOption = (id: string) => OPTIONS.some((option) => option.id === id)
export const takesNote = (id: string) =>
  id === CARE_NOTE || OPTIONS.some((option) => option.id === id && option.note !== undefined)

/** `Artwork.displayCare`: one entry an answer, "matte", or "framed:Oak, natural" with its note. */
export function writeAnswers({ chosen, notes }: CareAnswers): string[] {
  const withNote = (id: string) => {
    const note = takesNote(id) ? notes[id]?.trim() : ''
    return note ? `${id}:${note}` : id
  }
  const care = notes[CARE_NOTE]?.trim()
  return [...chosen.map(withNote), ...(care ? [`${CARE_NOTE}:${care}`] : [])]
}

export function readAnswers(displayCare: readonly string[]): CareAnswers {
  const answers: CareAnswers = { chosen: [], notes: {} }
  for (const entry of displayCare) {
    const colon = entry.indexOf(':')
    const id = colon === -1 ? entry : entry.slice(0, colon)
    if (id !== CARE_NOTE) answers.chosen.push(id)
    if (colon !== -1) answers.notes[id] = entry.slice(colon + 1)
  }
  return answers
}

/** The condition lives among the answers; the editor and the steps take it on its own. */
export function splitCondition(answers: CareAnswers): {
  answers: CareAnswers
  condition: Condition | null
} {
  const condition = CONDITIONS.find(({ id }) => answers.chosen.includes(id))?.id ?? null
  return {
    answers: {
      ...answers,
      chosen: answers.chosen.filter((id) => !CONDITION_IDS.includes(id)),
    },
    condition,
  }
}

/**
 * The answers to read, one line a question: "Frame and glass: Framed (Oak, natural), Glass".
 * The questions still open aren't there, nor the condition.
 */
export function careLines({
  artworkType,
  packingType,
  answers,
}: Pick<PieceFacts, 'artworkType' | 'packingType' | 'answers'>): { title: string; text: string }[] {
  const lines = questionsFor({ artworkType, packingType, chosen: answers.chosen }).map(
    ({ title, options }) => ({
      title,
      text: options
        .filter(({ id }) => answers.chosen.includes(id))
        .map(({ id, label }) => {
          const note = answers.notes[id]?.trim()
          return note ? `${label} (${note})` : label
        })
        .join(', '),
    }),
  )
  const care = answers.notes[CARE_NOTE]?.trim() ?? ''
  return [...lines, { title: 'How to care for it', text: care }].filter(({ text }) => text)
}

// ── The steps before Send for approval ────────────────────────────────────

/** The photos a buyer can't do without, by their label (ArtworkMedia.role). */
export const REQUIRED_VIEWS = [
  { role: 'front', label: 'Front' },
  { role: 'back', label: 'Back' },
  { role: 'detail', label: 'Detail' },
  { role: 'room', label: 'In a room' },
] as const
/** One more, for a piece with marks (UQ8). */
export const MARKS_VIEW = { role: 'marks', label: 'Marks or flaws' } as const

export const requiredViews = (condition: Condition | null) =>
  condition === 'condition_marks' ? [...REQUIRED_VIEWS, MARKS_VIEW] : REQUIRED_VIEWS

export type PieceFacts = {
  artworkType: string
  /** The unique-piece terms, accepted once by the artist. */
  termsAccepted: boolean
  pickup: 'added' | 'missing'
  priceCents: number | null
  /** Rich text. */
  materials: string | null
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
  weightKg: number | null
  packingType: PackingType | null
  /** Without the condition. */
  answers: CareAnswers
  condition: Condition | null
  conditionNote: string
  /** The labels of its photos and videos. */
  views: readonly string[]
  /** How it's packed, for the pieces whose packing the insurer approves (./packing). */
  packingPlan: string
  packingPhotos: number
}

export type UniqueStepId =
  | 'terms'
  | 'pickup'
  | 'price'
  | 'piece'
  | 'packing'
  | 'care'
  | 'packingPlan'
  | 'photos'
  | 'condition'
export type UniqueStep = { id: UniqueStepId; label: string; done: boolean }

/** Rich text with words in it: "<p></p>" has none. */
export const hasText = (html: string | null) =>
  Boolean(
    html
      ?.replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim(),
  )

/** The questions still to answer, by their id. */
export function unanswered({
  artworkType,
  packingType,
  answers,
}: Pick<PieceFacts, 'artworkType' | 'packingType' | 'answers'>): string[] {
  const open = questionsFor({ artworkType, packingType, chosen: answers.chosen })
    .filter(({ options }) => {
      const chosen = options.filter(({ id }) => answers.chosen.includes(id))
      return (
        chosen.length === 0 || chosen.some(({ id, note }) => note && !answers.notes[id]?.trim())
      )
    })
    .map(({ id }) => id)
  return answers.notes[CARE_NOTE]?.trim() ? open : [...open, CARE_NOTE]
}

/** In the checklist's order. Send for approval waits for all of them, here and on the server. */
export function uniqueSteps(piece: PieceFacts): UniqueStep[] {
  const { heightCm, widthCm, depthCm, weightKg } = piece
  const views = requiredViews(piece.condition).filter(({ role }) => !piece.views.includes(role))
  const described = piece.conditionNote.trim() !== ''
  const packed = piece.packingPlan.trim() !== ''
  const packingApproval = needsPackingApproval({ ...piece, chosen: piece.answers.chosen })
  return [
    { id: 'terms', label: 'Unique-piece terms accepted', done: piece.termsAccepted },
    { id: 'pickup', label: 'Pickup address set', done: piece.pickup === 'added' },
    { id: 'price', label: 'Your price', done: piece.priceCents !== null },
    {
      id: 'piece',
      label: 'Materials, size and weight',
      done: hasText(piece.materials) && Boolean(heightCm && widthCm && depthCm && weightKg),
    },
    { id: 'packing', label: 'Packing type', done: piece.packingType !== null },
    { id: 'care', label: 'Display and care', done: unanswered(piece).length === 0 },
    ...(packingApproval
      ? [
          {
            id: 'packingPlan' as const,
            label: !packed
              ? 'How it’s packed: describe it'
              : piece.packingPhotos === 0
                ? 'How it’s packed: add a photo'
                : 'How it’s packed',
            done: packed && piece.packingPhotos > 0,
          },
        ]
      : []),
    {
      id: 'photos',
      label: views.length
        ? `Photos missing: ${views.map(({ label }) => label.toLowerCase()).join(', ')}`
        : 'Photos',
      done: views.length === 0,
    },
    {
      id: 'condition',
      label:
        piece.condition !== null && !described ? 'Condition: describe it in a note' : 'Condition',
      done: piece.condition !== null && described,
    },
  ]
}
