import type { DraftField } from '@/components/gallerist/locks'

import type { ArtworkFormData } from './index'

/**
 * docs/gallerists G3, shared by the two artwork editors (the studio page and the 3D editor's
 * artwork window): what isn't saved yet, for the save bar and the on-device draft.
 */

/** Each rich-text editor's own HTML for the text it loaded with (RichTextEditor `onReady`). */
export type RichTextLoaded = { technique: string | null; description: string | null }

export const NO_RICH_TEXT_LOADED: RichTextLoaded = { technique: null, description: null }

/**
 * A rich-text field counts as changed only when it differs from both the loaded text and the
 * editor's own form of it: the editor rewrites loaded HTML on mount (an empty field becomes <p></p>).
 */
export const richTextChanged = (
  field: 'technique' | 'description',
  formData: ArtworkFormData,
  baseline: ArtworkFormData | null,
  loaded: RichTextLoaded,
) =>
  baseline !== null &&
  loaded[field] !== null &&
  formData[field] !== baseline[field] &&
  formData[field] !== loaded[field]

const DRAFT_LABELS: Partial<Record<keyof ArtworkFormData, string>> = {
  title: 'Title',
  author: 'Author',
  year: 'Year',
  technique: 'Technique',
  dimensions: 'Dimensions',
  description: 'Description',
  textContent: 'Text',
  textContentSecond: 'Text (second language)',
}

/** The text fields changed since the form loaded: what a takeover keeps on this device. */
export function artworkDraftFields(
  formData: ArtworkFormData,
  baseline: ArtworkFormData | null,
  loaded: RichTextLoaded,
): DraftField[] {
  if (!baseline) return []
  const fields: DraftField[] = []
  for (const [key, label] of Object.entries(DRAFT_LABELS)) {
    const field = key as keyof ArtworkFormData
    const rich = field === 'technique' || field === 'description'
    const changed = rich
      ? richTextChanged(field, formData, baseline, loaded)
      : formData[field] !== baseline[field]
    const value = formData[field]
    if (changed && typeof value === 'string' && label) {
      fields.push({ key, label, value, html: rich })
    }
  }
  return fields
}

/** Put a draft's fields back into the form (Apply my draft). */
export const withDraft = (form: ArtworkFormData, fields: DraftField[]): ArtworkFormData => ({
  ...form,
  ...Object.fromEntries(fields.map((field) => [field.key, field.value])),
})
