import { isPackingType, type PackingType } from './piece'

/**
 * What the artist ticks and photographs before the courier comes (docs/unique-sales UQ19; PLAN.md ›
 * The packing guide, and our insurer's rules): steps by packing type, the same last two for every
 * piece. A piece whose packing our insurer approved (UQ8) starts with "exactly as approved". Pure
 * and client-safe: the artist's page and the server's check are the same code.
 */

export type ChecklistItem = { id: string; label: string }

const AS_APPROVED: ChecklistItem = {
  id: 'as_approved',
  label: 'Packed exactly as in the packing our insurer approved',
}

const CORNERS = { id: 'corners', label: 'A protector on each of the four corners' }
const WRAPPED = { id: 'wrapped', label: 'Wrapped in bubble wrap, bubbles facing out' }
const BOX = {
  id: 'double_box',
  label: 'In a double-wall box, with at least 5 cm of padding on every side',
}

const BY_TYPE: Record<PackingType, ChecklistItem[]> = {
  works_on_paper: [
    { id: 'tissue', label: 'Covered with acid-free tissue or glassine' },
    { id: 'boards', label: 'Flat between two rigid boards, larger than the work' },
    CORNERS,
    { id: 'flat_box', label: 'In a flat box, the boards unable to slide' },
  ],
  unframed_canvas: [
    { id: 'surface', label: 'The painted side covered with glassine, nothing pressing on it' },
    CORNERS,
    WRAPPED,
    BOX,
  ],
  framed: [
    { id: 'hardware', label: 'Hooks and wire taped down, so they can’t scratch' },
    CORNERS,
    WRAPPED,
    BOX,
  ],
  framed_glazed: [
    {
      id: 'glass_taped',
      label: 'Glass taped in a cross with low-tack tape (not needed for acrylic)',
    },
    { id: 'hardware', label: 'Hooks and wire taped down, so they can’t scratch' },
    CORNERS,
    WRAPPED,
    BOX,
  ],
  sculpture: [
    { id: 'parts', label: 'Loose and fragile parts wrapped one by one' },
    WRAPPED,
    { id: 'nothing_moves', label: 'Fixed inside the box or crate: nothing moves when shaken' },
  ],
}

/** Without a packing type, the general steps. */
const GENERAL: ChecklistItem[] = [CORNERS, WRAPPED, BOX]

const LAST: ChecklistItem[] = [
  { id: 'no_branding', label: 'No logo or the word “art” on the box' },
  { id: 'documents_inside', label: 'The certificate signed, and the thank-you letter, inside' },
]

export function packingChecklist({
  packingType,
  approvedPacking,
}: {
  packingType: PackingType | null
  /** Our insurer approved its packing (UQ8): it has to be packed that way. */
  approvedPacking: boolean
}): ChecklistItem[] {
  return [
    ...(approvedPacking ? [AS_APPROVED] : []),
    ...(packingType ? BY_TYPE[packingType] : GENERAL),
    ...LAST,
  ]
}

/** The checklist of a piece as it was sold: its packing type then, and the insurer's approval. */
export const saleChecklist = (sale: {
  piece: unknown
  artwork: { packingApprovedAt: Date | null }
}) => {
  const { packingType } = sale.piece as { packingType?: string | null }
  return packingChecklist({
    packingType: isPackingType(packingType) ? packingType : null,
    approvedPacking: sale.artwork.packingApprovedAt !== null,
  })
}

/** The photos, in two steps: the work before it's wrapped, then the parcel. */
export const PACKING_PHOTO_STEPS = [
  {
    id: 'work',
    label: 'The work',
    hint: 'Before you wrap it: the front and the back, and any mark it has.',
    min: 2,
    max: 8,
  },
  {
    id: 'parcel',
    label: 'The packed parcel',
    hint: 'Open, before you close it, then closed and taped.',
    min: 2,
    max: 8,
  },
] as const
export type PackingPhotoStep = (typeof PACKING_PHOTO_STEPS)[number]['id']

export const isPackingPhotoStep = (value: unknown): value is PackingPhotoStep =>
  PACKING_PHOTO_STEPS.some(({ id }) => id === value)

/** What is still missing before "It's packed", in plain words; empty when nothing is. */
export function packingMissing({
  items,
  checked,
  photos,
}: {
  items: readonly ChecklistItem[]
  checked: readonly string[]
  photos: readonly { step: PackingPhotoStep }[]
}): string[] {
  return [
    ...items.filter(({ id }) => !checked.includes(id)).map(({ label }) => label),
    ...PACKING_PHOTO_STEPS.filter(
      ({ id, min }) => photos.filter(({ step }) => step === id).length < min,
    ).map(({ label, min }) => `${min} photos of ${label.toLowerCase()}`),
  ]
}
