import { expect, test } from '@playwright/test'

import { canBuyAtOnce, coverFrom } from '@/lib/uniqueSales/insurer'
import { needsPackingApproval } from '@/lib/uniqueSales/packing'
import {
  careLines,
  isOriginalOnSale,
  PACKING_TYPES,
  parsePriceCents,
  type PieceFacts,
  questionsFor,
  readAnswers,
  toggleAnswer,
  uniqueStatusOf,
  uniqueSteps,
  writeAnswers,
} from '@/lib/uniqueSales/piece'

/**
 * "Sell as unique piece" (docs/unique-sales UQ4), the rules the editor and the server share: the
 * price as typed, what each kind of piece is asked, and the steps before it can be sent for
 * approval. No browser, no database.
 */

const COMPLETE: PieceFacts = {
  artworkType: 'image',
  termsAccepted: true,
  pickup: 'added',
  priceCents: 145_000,
  materials: '<p>Oil on linen</p>',
  heightCm: 80,
  widthCm: 60,
  depthCm: 3.5,
  weightKg: 2.4,
  packingType: 'unframed_canvas',
  answers: {
    chosen: [
      'ready_to_hang',
      'hang_wire',
      'assembly_none',
      'indoor_only',
      'fragile_none',
      'matte',
      'unframed',
      'edges_painted',
      'signed_back',
    ],
    notes: { care: 'Dust with a dry soft brush only.' },
  },
  condition: 'condition_clean',
  conditionNote: 'As new, never framed.',
  views: ['front', 'back', 'detail', 'room'],
  packingPlan: '',
  packingPhotos: 0,
}
const missing = (patch: Partial<PieceFacts>) =>
  uniqueSteps({ ...COMPLETE, ...patch })
    .filter((step) => !step.done)
    .map((step) => step.id)

test('a price is read as it is usually typed, never a thousand times smaller', () => {
  const cases: [string, number][] = [
    ['1450', 145_000],
    ['1,450', 145_000],
    ['1.450', 145_000],
    ['€1,450', 145_000],
    [' 1 450 ', 145_000],
    ['1450.50', 145_050],
    ['1450,5', 145_050],
    ['1,450.50', 145_050],
    ['1.450,50', 145_050],
    ['12,500,000', 1_250_000_000],
  ]
  for (const [typed, cents] of cases) expect(parsePriceCents(typed), typed).toBe(cents)
  for (const bad of ['', '0', '-5', 'abc', '1,45,0', '1450.505', '1e5', '99999999999']) {
    expect(parsePriceCents(bad), bad).toBeNull()
  }
})

test('the questions follow the kind of piece', () => {
  const ids = (packingType: PieceFacts['packingType'], artworkType = 'image') =>
    questionsFor({ artworkType, packingType, chosen: [] }).map((question) => question.id)
  // A sculpture isn't asked about canvas edges or framing.
  expect(ids('sculpture', 'object')).not.toContain('edges')
  expect(ids('sculpture', 'object')).not.toContain('framing')
  expect(ids('unframed_canvas')).toContain('edges')
  expect(ids('works_on_paper')).not.toContain('edges')

  const displayOptions = (packingType: PieceFacts['packingType']) =>
    questionsFor({ artworkType: 'image', packingType, chosen: [] })
      .find((question) => question.id === 'display')
      ?.options.map((option) => option.id)
  // A drawing isn't offered a pedestal; a sculpture is.
  expect(displayOptions('works_on_paper')).not.toContain('needs_pedestal')
  expect(displayOptions('sculpture')).toContain('needs_pedestal')

  // How it hangs is asked of a sculpture only when it goes on a wall.
  const hangs = (chosen: string[]) =>
    questionsFor({ artworkType: 'object', packingType: 'sculpture', chosen }).some(
      (question) => question.id === 'hang',
    )
  expect(hangs(['stands_alone'])).toBe(false)
  expect(hangs(['wall_mounted'])).toBe(true)
})

test('answers that contradict each other replace one another', () => {
  expect(toggleAnswer(['matte', 'varnished'], 'gloss')).toEqual(['varnished', 'gloss'])
  expect(toggleAnswer(['framed', 'glass'], 'unframed')).toEqual(['unframed'])
  expect(toggleAnswer(['indoor_only', 'no_direct_sun'], 'outdoor_ok')).toEqual([
    'no_direct_sun',
    'outdoor_ok',
  ])
  // A second press takes it off.
  expect(toggleAnswer(['matte'], 'matte')).toEqual([])
})

test('answers and their notes survive being stored', () => {
  const answers = {
    chosen: ['framed', 'fragile_yes', 'matte'],
    notes: { framed: 'Oak: natural, 2 cm', fragile_yes: 'The left wing', care: 'Dry brush: only.' },
  }
  expect(readAnswers(writeAnswers(answers))).toEqual(answers)
  // A note without its answer isn't kept, but for the care note, which has no chip.
  expect(readAnswers(writeAnswers({ chosen: [], notes: { framed: 'Oak', care: 'Dust' } }))).toEqual(
    {
      chosen: [],
      notes: { care: 'Dust' },
    },
  )
})

test('a complete piece has no step left; each gap leaves its own', () => {
  expect(missing({})).toEqual([])
  expect(missing({ termsAccepted: false })).toEqual(['terms'])
  expect(missing({ pickup: 'missing' })).toEqual(['pickup'])
  expect(missing({ priceCents: null })).toEqual(['price'])
  // Empty rich text is empty.
  expect(missing({ materials: '<p></p>' })).toEqual(['piece'])
  expect(missing({ weightKg: null })).toEqual(['piece'])
  expect(missing({ depthCm: null })).toEqual(['piece'])
  expect(missing({ views: ['front', 'detail'] })).toEqual(['photos'])
  expect(missing({ condition: null })).toEqual(['condition'])
  expect(missing({ answers: { chosen: [], notes: {} } })).toEqual(['care'])
  // "Framed" needs its material and color.
  const framed = COMPLETE.answers.chosen.map((id) => (id === 'unframed' ? 'framed' : id))
  const notes = COMPLETE.answers.notes
  expect(missing({ answers: { chosen: framed, notes } })).toEqual(['care'])
  expect(missing({ answers: { chosen: framed, notes: { ...notes, framed: 'Oak' } } })).toEqual([])
  // Without a packing type it also isn't asked the right questions, but only that step is named.
  expect(missing({ packingType: null })).toContain('packing')
  // A sheet of paper is asked its depth too (owner, 2026-12-14: all four are mandatory).
  const paper = COMPLETE.answers.chosen.filter((id) => id !== 'edges_painted')
  expect(
    missing({ packingType: 'works_on_paper', depthCm: null, answers: { chosen: paper, notes } }),
  ).toEqual(['piece'])
  expect(
    missing({ packingType: 'works_on_paper', depthCm: 0.1, answers: { chosen: paper, notes } }),
  ).toEqual([])
})

test('the condition is always described, and its marks photographed', () => {
  const step = (patch: Partial<PieceFacts>, id: string) =>
    uniqueSteps({ ...COMPLETE, ...patch }).find((one) => one.id === id)
  // The insurer pays for no damage that was there before (docs/unique-sales, UQ8): with marks or
  // without, it's written down.
  for (const condition of ['condition_clean', 'condition_marks'] as const) {
    const views = [...COMPLETE.views, 'marks']
    expect(missing({ condition, views, conditionNote: ' ' })).toEqual(['condition'])
    expect(missing({ condition, views, conditionNote: 'A note' })).toEqual([])
  }
  expect(step({ conditionNote: '' }, 'condition')?.label).toBe('Condition: describe it in a note')
  expect(step({ condition: null }, 'condition')?.label).toBe('Condition')

  const marks = { condition: 'condition_marks', conditionNote: 'A scratch, top left' } as const
  expect(missing(marks)).toEqual(['photos'])
  expect(step(marks, 'photos')?.label).toBe('Photos missing: marks or flaws')
  expect(missing({ ...marks, views: [...COMPLETE.views, 'marks'] })).toEqual([])
})

test('the insurer approves the packing of sculptures, glass and anything fragile, and of nothing else', () => {
  const needs = (
    packingType: PieceFacts['packingType'],
    chosen: string[] = ['fragile_none'],
    artworkType = 'image',
  ) => needsPackingApproval({ artworkType, packingType, chosen })

  expect(needs('unframed_canvas')).toBe(false)
  expect(needs('works_on_paper')).toBe(false)
  expect(needs('framed')).toBe(false)
  expect(needs(null)).toBe(false)

  expect(needs('sculpture')).toBe(true)
  // An Object, whatever was chosen to pack it.
  expect(needs('unframed_canvas', ['fragile_none'], 'object')).toBe(true)
  expect(needs('unframed_canvas', ['fragile_yes'])).toBe(true)
  expect(needs('framed', ['framed', 'glass'])).toBe(true)
  // "With glass or acrylic": glass until it says acrylic.
  expect(needs('framed_glazed')).toBe(true)
  expect(needs('framed_glazed', ['framed', 'glass'])).toBe(true)
  expect(needs('framed_glazed', ['framed', 'acrylic'])).toBe(false)
  expect(needs('framed_glazed', ['framed', 'acrylic', 'fragile_yes'])).toBe(true)
})

test('those pieces say how they are packed, with a photo, before they can be sent', () => {
  const fragile: Partial<PieceFacts> = {
    answers: {
      chosen: COMPLETE.answers.chosen.map((id) => (id === 'fragile_none' ? 'fragile_yes' : id)),
      notes: { ...COMPLETE.answers.notes, fragile_yes: 'The gilded edge' },
    },
  }
  const label = (patch: Partial<PieceFacts>) =>
    uniqueSteps({ ...COMPLETE, ...patch }).find(({ id }) => id === 'packingPlan')?.label

  expect(label({})).toBeUndefined()
  expect(missing(fragile)).toEqual(['packingPlan'])
  expect(label(fragile)).toBe('How it’s packed: describe it')
  expect(missing({ ...fragile, packingPlan: '  ', packingPhotos: 2 })).toEqual(['packingPlan'])
  expect(missing({ ...fragile, packingPlan: 'Two boxes.' })).toEqual(['packingPlan'])
  expect(label({ ...fragile, packingPlan: 'Two boxes.' })).toBe('How it’s packed: add a photo')
  expect(missing({ ...fragile, packingPlan: 'Two boxes.', packingPhotos: 1 })).toEqual([])
  expect(label({ ...fragile, packingPlan: 'Two boxes.', packingPhotos: 1 })).toBe('How it’s packed')
})

test('where the insurer covers a shipment from', () => {
  for (const country of ['PT', 'ES', 'GB', 'IS', 'LI', 'US']) {
    expect(coverFrom(country), country).toBe('everywhere')
  }
  for (const country of ['CA', 'JP', 'KR', 'CH', 'SG', 'AU', 'HK', 'NO', 'NZ', 'IL']) {
    expect(coverFrom(country), country).toBe('abroad')
  }
  // Nowhere else, nor when nobody knows where it is.
  for (const country of ['MX', 'BR', 'ZA', 'IN', 'RU', 'UA', '', null, undefined]) {
    expect(coverFrom(country), String(country)).toBe('none')
  }
})

test('a piece is bought at once only where its shipment is covered', () => {
  expect(canBuyAtOnce({ from: 'PT', to: 'PT' })).toBe(true)
  expect(canBuyAtOnce({ from: 'PT', to: 'JP' })).toBe(true)
  // Covered abroad only: never to a buyer in the same country.
  expect(canBuyAtOnce({ from: 'CH', to: 'DE' })).toBe(true)
  expect(canBuyAtOnce({ from: 'CH', to: 'CH' })).toBe(false)
  expect(canBuyAtOnce({ from: 'MX', to: 'ES' })).toBe(false)
  expect(canBuyAtOnce({ from: null, to: 'ES' })).toBe(false)
})

test('every question is in words anyone knows', () => {
  const words = [
    ...PACKING_TYPES.map(({ label }) => label),
    ...['works_on_paper', 'framed_glazed', 'sculpture'].flatMap((packingType) =>
      questionsFor({
        artworkType: 'image',
        packingType: packingType as PieceFacts['packingType'],
        chosen: [],
      }).flatMap(({ title, options }) => [title, ...options.map(({ label }) => label)]),
    ),
  ]
  // "Glazing" is the trade's word for the glass; "Signature" alone is the artist's, in Profile.
  for (const word of words) expect(word).not.toMatch(/glaz|^signature$/i)
})

test('on sale means switched on and approved', () => {
  expect(isOriginalOnSale({ uniqueEnabled: true, uniqueReview: 'approved' })).toBe(true)
  expect(isOriginalOnSale({ uniqueEnabled: true, uniqueReview: 'submitted' })).toBe(false)
  expect(isOriginalOnSale({ uniqueEnabled: false, uniqueReview: 'approved' })).toBe(false)
})

test('the answers read as one line a question, with their notes, and no open question', () => {
  const lines = careLines({
    artworkType: 'image',
    packingType: 'framed_glazed',
    answers: {
      chosen: ['ready_to_hang', 'indoor_only', 'no_direct_sun', 'framed', 'glass'],
      notes: { framed: 'Oak, natural', care: 'Dust it.\nNo water.' },
    },
  })
  expect(lines).toEqual([
    { title: 'How is it displayed?', text: 'Ready to hang' },
    { title: 'Where can it live?', text: 'Indoors only, Away from direct sunlight' },
    { title: 'Frame and glass', text: 'Framed (Oak, natural), Glass' },
    { title: 'How to care for it', text: 'Dust it.\nNo water.' },
  ])
})

test('where a piece stands, in words', () => {
  const at = (piece: Partial<Parameters<typeof uniqueStatusOf>[0]>) =>
    uniqueStatusOf({ enabled: true, review: 'draft', status: 'available', ...piece }).label
  expect(at({})).toBe('Draft, not on sale')
  expect(at({ review: 'submitted' })).toBe('Waiting for approval')
  expect(at({ review: 'changes_requested' })).toBe('Changes requested, not on sale')
  expect(at({ review: 'approved' })).toBe('On sale')
  expect(at({ enabled: false, review: 'approved' })).toBe('Draft, not on sale')
  expect(at({ review: 'approved', status: 'sold' })).toBe('Sold')
})
