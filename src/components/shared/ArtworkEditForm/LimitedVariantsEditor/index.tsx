'use client'

import { useEffect, useState } from 'react'
import { formatCm } from '@/lib/print-providers/format'
import { ArrowClockwise, CaretDown, Plus } from '@phosphor-icons/react'
import c from 'classnames'

import { Callout } from '@/components/admin/ui/Callout'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { ErrorText } from '@/components/ui/ErrorText'
import { Input } from '@/components/ui/Input'
import { SelectDropdown, type SelectOption } from '@/components/ui/SelectDropdown'
import { CustomSizeInputs } from '@/components/PrintWizard/CustomSizeInputs'

import { LIMITED_BORDER_MIN_CM, MAX_LIMITED_VARIANTS } from '@/lib/editions/validateVariant'
import type { LimitedVariantDraft } from '@/lib/editions/types'
import {
  computeSheetLayout,
  isFixedSheet,
  seedSheetForVariant,
  TPS_BORDER_REFERENCE_WIDTH_CM,
  TPS_BORDER_CAP_FRACTION,
} from '@/lib/editions/sheetLayout'
import { buildTpsRecipe, formatTpsRecipe } from '@/lib/editions/tpsRecipe'
import { estimateVariantMarginCents } from '@/lib/editions/variantMargin'
import { nameLooksLikeSize } from '@/lib/editions/variantName'
import { TPS_PAPERS, TPS_SIZE_BOUNDS, MIN_SHORT_EDGE_CM } from '@/lib/print-providers/printspace'
import type { PrintLongEdgeBounds } from '@/lib/print-providers/printspace'
import { LockNote } from '../LockNote'
import { getGalleryRateForEditor } from './galleryRateAction'
import { remapIndexKeys } from './remapIndexKeys'

import styles from './LimitedVariantsEditor.module.scss'

const PAPER_OPTIONS: SelectOption[] = TPS_PAPERS.map((p) => ({ value: p.id, label: p.label }))

// Aspect-locked custom-size bounds for a variant — identical clamps to the
// buyer wizard (same TPS limits, aspect locked to the artwork).
const SIZE_CUSTOM = {
  minCm: TPS_SIZE_BOUNDS.minCm,
  maxCm: TPS_SIZE_BOUNDS.maxCm,
  stepCm: TPS_SIZE_BOUNDS.stepCm,
  aspectLocked: true as const,
}

/** A reusable variant spec from the artist's other artworks (see the
 *  /variant-templates API route) — applied as a prefilled draft. */
type VariantTemplate = {
  name: string
  paperId: string
  widthCm: number
  heightCm: number
  borderCm: number
  /** Present only for FIXED-SHEET templates. When set, these — not the print
   *  size — are what the template really carries, and the image is re-derived
   *  for whatever artwork it lands on. */
  sheetWidthCm: number | null
  sheetHeightCm: number | null
  editionSize: number
  priceEuros: string
  sourceArtworkTitle: string
}

type Props = {
  variants: LimitedVariantDraft[]
  aspectRatio: number
  longEdgeBounds: PrintLongEdgeBounds | null
  onChange: (next: LimitedVariantDraft[]) => void
  /** Saved artwork id — enables "Apply saved variant" (templates come from
   *  the artist's other artworks; unsaved new artworks have none). */
  artworkId?: string | null
  /**
   * Admin / superAdmin — only they can take a live variant off sale (Unblock), and change a live
   * variant's price (docs/price-lock P1: a size on sale is final for everyone else).
   */
  isAdmin?: boolean
  /** Admin-only: take a live variant off sale to edit it (`blocked: false`). */
  onUnblockVariant?: (variantId: string) => void
  /** Put an off-sale variant on sale ("Ready to Sell"). Saves the form, then
   *  publishes a draft (materializes its edition) or resumes a previously
   *  unblocked variant. */
  onReadyToSellVariant?: (index: number) => void
  /** Delete a SAVED variant on the server, at once — the artist confirms and
   *  it is gone, rather than waiting on an artwork save that may never come.
   *  Rows with no id were never persisted, so they skip this and are simply
   *  dropped from the list. Resolves false (with `error`) when the server
   *  refuses — on-sale, sold copies, last variant — and the row is kept. */
  onDeleteVariant?: (variantId: string) => Promise<{ ok: boolean; error?: string }>
  /** Save JUST this variant's name + price, without saving the artwork. Lets
   *  the artist raise a price or fix a name in place instead of scrolling to
   *  the form's Save — and it can't be blocked by an unrelated variant whose
   *  geometry has drifted. Physical fields still go through the artwork save. */
  onSaveVariant?: (
    variantId: string | null,
    values: LimitedVariantDraft,
  ) => Promise<{ ok: boolean; error?: string; variantId?: string }>
  /** Display only: how many variants have unsaved changes (the "Unsaved" banner's
   *  count), for the page's save bar. Reported on every change, and 0 on unmount. */
  onDirtyCountChange?: (count: number) => void
}

/**
 * Flexible editor for a limited edition's variants: one mandatory variant
 * plus an "Add variant" CTA up to MAX_LIMITED_VARIANTS. No empty rows —
 * the artist only ever sees the variants they've added. Published variants
 * are locked (size + edition size frozen once numbers can sell).
 */
export const LimitedVariantsEditor = ({
  variants,
  aspectRatio,
  longEdgeBounds,
  onChange,
  artworkId = null,
  isAdmin = false,
  onUnblockVariant,
  onReadyToSellVariant,
  onDeleteVariant,
  onSaveVariant,
  onDirtyCountChange,
}: Props) => {
  const keyFor = (v: LimitedVariantDraft, i: number) => v.id ?? `new-${i}`
  // A variant with nothing worth summarizing still needs its fields visible.
  const isEmpty = (v: LimitedVariantDraft) => !v.name && !(v.widthCm > 0) && !v.priceEuros
  // Expanded state per row. Variants default collapsed to a compact summary
  // list; only empty/incomplete ones start open so required fields aren't hidden.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    variants.forEach((v, i) => {
      init[keyFor(v, i)] = isEmpty(v)
    })
    return init
  })
  const toggle = (k: string) => setExpanded((e) => ({ ...e, [k]: !e[k] }))

  // The owner's commission (Admin › Sales › Pricing), for the margin hint. Null until it arrives,
  // and on a failed request: the hint is skipped, never computed at a guessed rate.
  const [galleryRate, setGalleryRate] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    getGalleryRateForEditor()
      .then((rate) => live && setGalleryRate(rate))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  // Presentation-only per-variant "fixed sheet" UI mode, keyed like
  // `expanded` above and seeded from isFixedSheet(variant) on mount.
  // Deliberately NOT re-derived from isFixedSheet(variant) on every render:
  // the sheet inputs coerce an empty/lone-"." field to a literal 0 via
  // `Number(...) || 0`, and isFixedSheet requires BOTH dimensions > 0 — so
  // a data-derived gate would flip the whole input block back to adaptive
  // mid-keystroke, disappearing the field the artist is typing into.
  // Persistence is unaffected: sheetWidthCm/sheetHeightCm nullability is
  // still the only thing that's saved or read by the server.
  const [sheetMode, setSheetModeMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    variants.forEach((v, i) => {
      init[keyFor(v, i)] = isFixedSheet(v)
    })
    return init
  })
  const isFixedFor = (v: LimitedVariantDraft, i: number) =>
    sheetMode[keyFor(v, i)] ?? isFixedSheet(v)

  // Per-variant "tried to go live" flag. Validation is silent until the artist
  // clicks "Ready to Sell"; then required-field errors show for that card and
  // clear live as each field is fixed (the gallery form-validation convention).
  const [triedReadyToSell, setTriedReadyToSell] = useState<Record<string, boolean>>({})
  // Why the last "Ready to Sell" click refused, shown next to the button that
  // refused. Putting one variant on sale saves the WHOLE form, so the blocker
  // is often a DIFFERENT card — previously the click expanded that card and
  // returned, which reads as "the button does nothing" when the card is
  // scrolled out of view.
  const [readyToSellBlockedBy, setReadyToSellBlockedBy] = useState<string | null>(null)

  const update = (index: number, patch: Partial<LimitedVariantDraft>) => {
    onChange(variants.map((v, i) => (i === index ? { ...v, ...patch } : v)))
  }

  const add = () => {
    if (variants.length >= MAX_LIMITED_VARIANTS) return
    // The new row is appended at the current length — open it for editing.
    setExpanded((e) => ({ ...e, [`new-${variants.length}`]: true }))
    onChange([
      ...variants,
      {
        name: '',
        paperId: TPS_PAPERS[0].id,
        widthCm: 0,
        heightCm: 0,
        borderCm: LIMITED_BORDER_MIN_CM,
        editionSize: 50,
        priceEuros: '',
      },
    ])
  }

  const remove = (index: number) => {
    // Unsaved rows are keyed by index (see keyFor) — deleting one shifts
    // every later sibling's index, so both index-keyed state maps must be
    // remapped or a later row inherits a removed row's stale entry.
    const removedKey = keyFor(variants[index], index)
    setExpanded((e) => remapIndexKeys(e, index, removedKey))
    setSheetModeMap((m) => remapIndexKeys(m, index, removedKey))
    onChange(variants.filter((_, i) => i !== index))
  }

  // Deleting is destructive and now IMMEDIATE for a saved variant, so it asks
  // first. `pendingDelete` is the row awaiting confirmation; the modal stays
  // open on failure with the server's reason, since the row is still there and
  // the artist needs to know why.
  const [pendingDelete, setPendingDelete] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // ── Per-variant save ─────────────────────────────────────────────
  // Each card saves itself: an artist shouldn't scroll to the bottom of the
  // artwork form to store one variant, and the whole-artwork save re-validates
  // EVERY variant, so one drifted row can block an edit to a healthy one.
  //
  // `baselines` is what is currently STORED for each saved variant, so we can
  // tell "edited but not saved" from "same as the database". Rows are keyed by
  // id; a brand-new row has none yet and counts as dirty by definition.
  const snapshotOf = (v: LimitedVariantDraft) =>
    JSON.stringify({
      name: v.name,
      paperId: v.paperId,
      widthCm: v.widthCm,
      heightCm: v.heightCm,
      borderCm: v.borderCm,
      sheetWidthCm: v.sheetWidthCm ?? null,
      sheetHeightCm: v.sheetHeightCm ?? null,
      editionSize: v.editionSize,
      priceEuros: v.priceEuros ?? '',
    })

  const [baselines, setBaselines] = useState<Record<string, string>>({})
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState<string | null>(null)
  const [saveErrorByKey, setSaveErrorByKey] = useState<Record<string, string>>({})

  useEffect(() => {
    const missing = variants.filter((v) => v.id && !(v.id in baselines))
    if (missing.length === 0) return
    setBaselines((prev) => {
      const next = { ...prev }
      for (const v of missing) next[v.id as string] = snapshotOf(v)
      return next
    })
  }, [variants, baselines])

  /** Is there something here the database doesn't have yet? A row with no id
   *  has never been saved, so it always is — provided it's worth saving. */
  const variantIsDirty = (v: LimitedVariantDraft) => {
    if (!v.id) return Boolean(v.name?.trim()) && v.widthCm > 0
    const base = baselines[v.id]
    if (!base) return false
    return base !== snapshotOf(v)
  }

  const dirtyCount = variants.filter(variantIsDirty).length

  const saveVariant = async (index: number) => {
    const v = variants[index]
    if (!onSaveVariant) return
    // New rows have no id to key state by, so fall back to the row key.
    const key = v.id ?? keyFor(v, index)

    setSavingKey(key)
    setSavedKey(null)
    setSaveErrorByKey((e) => {
      const next = { ...e }
      delete next[key]
      return next
    })
    try {
      const res = await onSaveVariant(v.id ?? null, v)
      if (!res.ok) {
        setSaveErrorByKey((e) => ({ ...e, [key]: res.error || 'Could not save this variant.' }))
        return
      }
      // A create hands back the new id — adopt it so the row stops being "new"
      // and the artwork save updates it instead of creating a duplicate.
      const savedId = res.variantId ?? v.id
      if (savedId) {
        if (savedId !== v.id) update(index, { id: savedId })
        setBaselines((prev) => ({ ...prev, [savedId]: snapshotOf({ ...v, id: savedId }) }))
        setSavedKey(savedId)
      }
    } finally {
      setSavingKey(null)
    }
  }

  const requestDelete = (index: number) => {
    setDeleteError(null)
    setPendingDelete(index)
  }

  const cancelDelete = () => {
    setPendingDelete(null)
    setDeleteError(null)
  }

  const confirmDelete = async () => {
    if (pendingDelete === null) return
    const index = pendingDelete
    const variantId = variants[index]?.id

    // A row that was never saved exists only in this form — nothing to call.
    if (!variantId || !onDeleteVariant) {
      remove(index)
      cancelDelete()
      return
    }

    setDeleting(true)
    setDeleteError(null)
    try {
      const res = await onDeleteVariant(variantId)
      if (!res.ok) {
        setDeleteError(res.error || 'Could not delete this variant.')
        return
      }
      remove(index)
      setPendingDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  // "Apply saved variant" — reuse a spec from the artist's other artworks
  // (ratio-matched by the API) instead of retyping it per photo. Loaded
  // lazily on first click; applying appends a prefilled, still-editable
  // draft with the height re-derived from THIS artwork's exact ratio.
  const [templates, setTemplates] = useState<VariantTemplate[] | null>(null)
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [templatesError, setTemplatesError] = useState<string | null>(null)
  /** Why the picker came back empty — the API distinguishes "no image
   *  dimensions", "nothing saved yet" and "nothing matches this ratio". */
  const [templatesReason, setTemplatesReason] = useState<string | null>(null)
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)

  const openTemplatePicker = async () => {
    setTemplatePickerOpen(true)
    if (templates !== null || templatesLoading || !artworkId) return
    setTemplatesLoading(true)
    setTemplatesError(null)
    try {
      const res = await fetch(`/api/artworks/${artworkId}/variant-templates`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load saved variants.')
      setTemplates(data.templates ?? [])
      setTemplatesReason(data.reason ?? null)
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : 'Failed to load saved variants.')
      setTemplates(null)
    } finally {
      setTemplatesLoading(false)
    }
  }

  const applyTemplate = (t: VariantTemplate) => {
    if (variants.length >= MAX_LIMITED_VARIANTS) return
    const key = `new-${variants.length}`
    setExpanded((e) => ({ ...e, [key]: true }))
    setTemplatePickerOpen(false)

    const isFixedTemplate = t.sheetWidthCm != null && t.sheetHeightCm != null

    // ADAPTIVE templates are offered only for EXACT aspect-ratio matches, so
    // the spec applies verbatim — identical print size, border and margins
    // across the whole series.
    //
    // FIXED-SHEET templates carry the sheet and the minimum border instead,
    // neither of which depends on the artwork, so they apply to ANY piece: we
    // re-derive the print size from this artwork's ratio inside the same sheet.
    const draft: LimitedVariantDraft = {
      name: t.name,
      paperId: t.paperId,
      widthCm: t.widthCm,
      heightCm: t.heightCm,
      borderCm: t.borderCm,
      editionSize: t.editionSize,
      priceEuros: t.priceEuros,
      ...(isFixedTemplate ? { sheetWidthCm: t.sheetWidthCm, sheetHeightCm: t.sheetHeightCm } : {}),
    }
    const applied = isFixedTemplate ? { ...draft, ...withDerivedImage(draft) } : draft

    // Keep the card's own toggle in step with the data it just received.
    if (isFixedTemplate) setSheetModeMap((m) => ({ ...m, [key]: true }))

    onChange([...variants, applied])
  }

  // Duplicate-size detection (TPS keys edition identity on print size).
  const sizeKey = (v: LimitedVariantDraft) => `${v.widthCm}x${v.heightCm}`
  const seen = new Map<string, number>()
  variants.forEach((v) => {
    if (v.widthCm > 0 && v.heightCm > 0) seen.set(sizeKey(v), (seen.get(sizeKey(v)) ?? 0) + 1)
  })
  const isDuplicate = (v: LimitedVariantDraft) =>
    v.widthCm > 0 && v.heightCm > 0 && (seen.get(sizeKey(v)) ?? 0) > 1

  // Required-field validation for going live — mirrors the server's
  // validateVariantInput so the artist never hits a blind 400. Aspect /
  // resolution bounds are already enforced by CustomSizeInputs, so here we only
  // guard presence + the simple numeric minimums.
  //
  // `isFixed` is the UI's own toggle state (see `sheetMode` above), NOT
  // isFixedSheet(v) — a mid-edit sheet field can be a transient 0, and
  // gating the error on the DATA rather than the artist's chosen mode would
  // hide the error exactly when the state is invalid (silence instead of a
  // guardrail). Keying off `isFixed` also matches the server's `hasAnySheet`
  // check (`!= null`, so a lingering 0 still counts as "a sheet is set"),
  // closing the blind-400 gap that used to exist here.
  const fieldErrorsOf = (v: LimitedVariantDraft, isFixed: boolean) => ({
    name: !v.name.trim() ? 'Name is required.' : null,
    size: !(v.widthCm > 0 && v.heightCm > 0) ? 'Set a print size.' : null,
    border: !(v.borderCm >= LIMITED_BORDER_MIN_CM)
      ? `Border must be at least ${LIMITED_BORDER_MIN_CM} cm.`
      : null,
    editionSize: !(Number.isInteger(v.editionSize) && v.editionSize >= 1)
      ? 'Enter how many copies (at least 1).'
      : null,
    price:
      !v.priceEuros || !(Number(v.priceEuros) > 0)
        ? 'Price is required and must be greater than 0.'
        : null,
    sheet: !isFixed
      ? null
      : !((v.sheetWidthCm ?? 0) > 0 && (v.sheetHeightCm ?? 0) > 0)
        ? 'Enter both sheet dimensions.'
        : !((v.sheetWidthCm as number) >= TPS_BORDER_REFERENCE_WIDTH_CM)
          ? `The sheet must be at least ${TPS_BORDER_REFERENCE_WIDTH_CM} cm wide.`
          : !(
                v.borderCm <=
                Math.min(v.sheetWidthCm as number, v.sheetHeightCm as number) *
                  TPS_BORDER_CAP_FRACTION +
                  0.001
              )
            ? 'The border is too large for this sheet — use at most a quarter of its shortest side.'
            : !(v.widthCm > 0 && v.heightCm > 0)
              ? 'That sheet and border leave no printable area.'
              : Math.min(v.widthCm, v.heightCm) < MIN_SHORT_EDGE_CM
                ? `The derived print would be ${formatCm(v.heightCm)} × ${formatCm(v.widthCm)} cm — its shortest side must be at least ${MIN_SHORT_EDGE_CM} cm. Use a bigger sheet or a smaller border.`
                : null,
  })
  const variantHasErrors = (v: LimitedVariantDraft, i: number) =>
    isDuplicate(v) || Object.values(fieldErrorsOf(v, isFixedFor(v, i))).some((e) => e !== null)

  // In fixed-sheet mode the image size is DERIVED, never typed. Recompute
  // it whenever the sheet or the minimum border changes so widthCm /
  // heightCm — which the server, pricing and the uniqueness key all read —
  // stay in lockstep with what will actually print.
  const withDerivedImage = (v: LimitedVariantDraft): Partial<LimitedVariantDraft> => {
    if (!isFixedSheet(v)) return {}
    const layout = computeSheetLayout({
      sheetWidthCm: v.sheetWidthCm as number,
      sheetHeightCm: v.sheetHeightCm as number,
      minBorderCm: v.borderCm,
      aspectRatio,
    })
    if (!layout) return {}
    return { widthCm: layout.imageWidthCm, heightCm: layout.imageHeightCm }
  }

  const setSheetMode = (index: number, fixed: boolean) => {
    const v = variants[index]
    setSheetModeMap((m) => ({ ...m, [keyFor(v, index)]: fixed }))
    if (!fixed) {
      update(index, { sheetWidthCm: null, sheetHeightCm: null })
      return
    }
    // Seed the sheet so the toggle always lands on a usable card — see
    // seedSheetForVariant for why a 0x0 seed is unsafe.
    const { sheetWidthCm, sheetHeightCm } = seedSheetForVariant({
      widthCm: v.widthCm,
      heightCm: v.heightCm,
      borderCm: v.borderCm,
      aspectRatio,
    })
    const next = { ...v, sheetWidthCm, sheetHeightCm }
    update(index, { sheetWidthCm, sheetHeightCm, ...withDerivedImage(next) })
  }

  const updateSheet = (index: number, patch: { sheetWidthCm?: number; sheetHeightCm?: number }) => {
    const next = { ...variants[index], ...patch }
    update(index, { ...patch, ...withDerivedImage(next) })
  }

  // The save bar's view of the "Unsaved" banner (display only).
  useEffect(() => {
    onDirtyCountChange?.(dirtyCount)
  }, [dirtyCount, onDirtyCountChange])
  useEffect(() => () => onDirtyCountChange?.(0), [onDirtyCountChange])

  return (
    <div className={styles.editor}>
      {dirtyCount > 0 && (
        <Callout tone="amber">
          {dirtyCount === 1
            ? 'One variant has unsaved changes.'
            : `${dirtyCount} variants have unsaved changes.`}{' '}
          Use “Save variant” on each card to store them now — leaving this page without saving loses
          them.
        </Callout>
      )}
      {/* The variants as a small table (artist.md §3): one bordered box, a head
          row, then each variant's expandable row. Nothing renders without one. */}
      {variants.length > 0 && (
        <div className={styles.table}>
          <div className={styles.tableHead} aria-hidden>
            <span>Variant</span>
            <span>Status</span>
          </div>
          {variants.map((variant, index) => {
            // Everything keys off one fact: a variant is LIVE (on sale) only while
            // it's published AND blocked. Live variants are frozen and can be taken
            // off sale (Unblock). Off-sale variants — a draft, or a published one an
            // admin has unblocked — are editable and show both "Ready to Sell" (put
            // on sale) and "Delete variant". This is purely per-variant; no variant
            // is special, and the other variants' state never affects this card.
            const isLive = variant.published === true && variant.blocked !== false
            const variantLocked = isLive
            // Take a live variant off sale to fix it — admin only.
            const showUnblock = isAdmin && isLive
            // Off-sale variants can be put on sale and deleted.
            const showReadyToSell = !isLive && !!onReadyToSellVariant
            // Copies already reserved/sold. A variant an admin has UNBLOCKED shows
            // no "Currently Selling" badge, yet real orders may own its numbers —
            // so the lock alone must not decide whether Delete is offered, or the
            // UI promises something the server can only refuse.
            const committedCount = variant.committedCount ?? 0
            const hasSales = committedCount > 0
            const showDelete = !isLive && !hasSales
            // What the badge says. `committedCount` above includes numbers claimed
            // by a PaymentIntent that no buyer ever paid for — someone opening
            // checkout and leaving — so showing it read "5 sold" on a variant with
            // zero orders. `soldCount` counts only copies a buyer actually took.
            const soldCount = variant.soldCount ?? 0
            const duplicateSize = isDuplicate(variant)
            const key = keyFor(variant, index)
            // Saving this card on its own. Offered only when something here differs
            // from what is stored, so the button is a statement of fact ("there is
            // something to save") rather than permanent furniture.
            const variantDirty = variantIsDirty(variant)
            const showSaveVariant = variantDirty && Boolean(onSaveVariant)
            const saveKey = variant.id ?? key
            const variantSaving = savingKey === saveKey
            const variantSaveError = saveErrorByKey[saveKey]
            const variantJustSaved = savedKey === variant.id && !variantDirty
            const isOpen = !!expanded[key]
            // The UI's own toggle state — see `sheetMode` above for why this,
            // not isFixedSheet(variant), drives everything this card renders.
            const isFixed = isFixedFor(variant, index)

            const fieldErrors = fieldErrorsOf(variant, isFixed)
            // Show a field's error only once the artist has tried to go live.
            const tried = !!triedReadyToSell[key]
            const errFor = (field: keyof typeof fieldErrors) => (tried ? fieldErrors[field] : null)

            // Putting one variant on sale saves the WHOLE form, so every variant
            // must be valid. Validate all on click; if any fail, reveal their errors
            // (expand the cards) and don't proceed — no blind 400.
            const handleReadyToSell = () => {
              const invalid = variants
                .map((v, i) => ({
                  key: keyFor(v, i),
                  name: v.name || `Variant ${i + 1}`,
                  bad: variantHasErrors(v, i),
                }))
                .filter((entry) => entry.bad)
              if (invalid.length > 0) {
                const flags = Object.fromEntries(invalid.map((entry) => [entry.key, true]))
                setTriedReadyToSell((t) => ({ ...t, ...flags }))
                setExpanded((e) => ({ ...e, ...flags }))
                const first = invalid[0]
                // Name the blocker — it is frequently not the card you clicked.
                setReadyToSellBlockedBy(
                  invalid.length === 1
                    ? `“${first.name}” needs fixing before anything can go on sale — its card is open below.`
                    : `${invalid.length} variants need fixing before anything can go on sale, starting with “${first.name}”.`,
                )
                // Take the artist to the problem rather than leaving them to hunt.
                requestAnimationFrame(() => {
                  document
                    .getElementById(`variant-card-${first.key}`)
                    ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                })
                return
              }
              setReadyToSellBlockedBy(null)
              onReadyToSellVariant?.(index)
            }

            return (
              <div key={key} id={`variant-card-${key}`} className={styles.row}>
                <Button
                  type="button"
                  variant="bare"
                  font="dashboard"
                  className={styles.rowHeader}
                  onClick={() => toggle(key)}
                  aria-expanded={isOpen}
                >
                  <span className={styles.rowName}>{variant.name || `Variant ${index + 1}`}</span>
                  <span className={styles.rowStatus}>
                    {isLive && (
                      <StatusPill tone="green" shape="tag" dot label="Currently selling" />
                    )}
                    {soldCount > 0 && (
                      <StatusPill
                        tone="amber"
                        shape="tag"
                        label={`${soldCount} sold${!isLive ? ' · paused' : ''}`}
                      />
                    )}
                    {soldCount === 0 && !isLive && hasSales && (
                      <StatusPill tone="amber" shape="tag" label="paused" />
                    )}
                  </span>
                  <CaretDown
                    size={16}
                    weight="light"
                    className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
                    aria-hidden
                  />
                </Button>

                {isOpen && (
                  <div className={styles.rowBody}>
                    {/* The lock is per-variant, so it is reported per-variant. A
                    sibling variant that is still a draft stays fully editable
                    and shows nothing. */}
                    {isLive &&
                      (isAdmin ? (
                        <LockNote>
                          <strong>This variant is on sale and frozen.</strong> Only its name and
                          price can change — raise the price as copies sell. Unblock it below to
                          edit anything else.
                        </LockNote>
                      ) : (
                        // docs/price-lock P3: final, and no way to ask (owner: emergencies only).
                        <LockNote>
                          <strong>This size is on sale.</strong> Its size, copies and price are
                          final.
                        </LockNote>
                      ))}
                    <div className={styles.field}>
                      <label htmlFor={`variant-${key}-name`} className={styles.label}>
                        Name
                      </label>
                      <Input
                        id={`variant-${key}-name`}
                        type="text"
                        size="bare"
                        inputClassName={styles.input}
                        value={variant.name}
                        // Editable even while on sale, like the price. The name is
                        // just a label — no invoice references it, and every live
                        // surface joins it fresh, so a rename never rewrites a
                        // record. The physical fields below stay frozen.
                        disabled={false}
                        placeholder="e.g. Small, Medium, Large"
                        invalid={!!errFor('name')}
                        onChange={(e) => update(index, { name: e.target.value })}
                        aria-describedby={`variant-${key}-name-help`}
                      />
                      {/* units.md "Variant names: words, not sizes": a size in the name is shown as
                          typed, in one unit, beside the real size. A hint, never a block: saving works. */}
                      <span
                        id={`variant-${key}-name-help`}
                        className={c(
                          styles.hint,
                          nameLooksLikeSize(variant.name) && styles.hintWarning,
                        )}
                      >
                        The size is shown next to the name. Don&apos;t write it in the name.
                      </span>
                      {isLive && (
                        <span className={styles.hint}>
                          You can rename this variant at any time — it updates everywhere it is
                          shown. Already-sent emails keep the name they were sent with.
                        </span>
                      )}
                      <ErrorText>{errFor('name')}</ErrorText>
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Paper</span>
                      <SelectDropdown<string>
                        options={PAPER_OPTIONS}
                        value={variant.paperId}
                        disabled={variantLocked}
                        onChange={(v) => update(index, { paperId: v })}
                      />
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Sheet size</span>
                      <div className={styles.modeToggle} role="group" aria-label="Sheet size mode">
                        <Button
                          type="button"
                          variant="bare"
                          font="dashboard"
                          className={styles.mode}
                          aria-pressed={!isFixed}
                          disabled={variantLocked}
                          onClick={() => setSheetMode(index, false)}
                        >
                          Grows with the print
                        </Button>
                        <Button
                          type="button"
                          variant="bare"
                          font="dashboard"
                          className={styles.mode}
                          aria-pressed={isFixed}
                          disabled={variantLocked}
                          onClick={() => setSheetMode(index, true)}
                        >
                          Fixed sheet
                        </Button>
                      </div>
                      <span className={styles.hint}>
                        {isFixed
                          ? 'You set the paper size; the print is sized to fit inside it and the borders are worked out for you.'
                          : 'The paper grows around the print — print size plus the border on every side.'}
                      </span>
                    </div>

                    {isFixed ? (
                      <div className={styles.twoCol}>
                        <div className={styles.field}>
                          <label htmlFor={`variant-${key}-sheet-height`} className={styles.label}>
                            Sheet height (cm)
                          </label>
                          <Input
                            id={`variant-${key}-sheet-height`}
                            type="text"
                            inputMode="decimal"
                            size="bare"
                            inputClassName={styles.input}
                            value={variant.sheetHeightCm ? String(variant.sheetHeightCm) : ''}
                            disabled={variantLocked}
                            invalid={!!errFor('sheet')}
                            onChange={(e) =>
                              updateSheet(index, {
                                sheetHeightCm: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0,
                              })
                            }
                          />
                        </div>
                        <div className={styles.field}>
                          <label htmlFor={`variant-${key}-sheet-width`} className={styles.label}>
                            Sheet width (cm)
                          </label>
                          <Input
                            id={`variant-${key}-sheet-width`}
                            type="text"
                            inputMode="decimal"
                            size="bare"
                            inputClassName={styles.input}
                            value={variant.sheetWidthCm ? String(variant.sheetWidthCm) : ''}
                            disabled={variantLocked}
                            invalid={!!errFor('sheet')}
                            onChange={(e) =>
                              updateSheet(index, {
                                sheetWidthCm: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0,
                              })
                            }
                          />
                        </div>
                      </div>
                    ) : (
                      <div className={styles.field}>
                        <span className={styles.label}>Print size (cm)</span>
                        <CustomSizeInputs
                          custom={SIZE_CUSTOM}
                          aspectRatio={aspectRatio}
                          longEdgeBounds={longEdgeBounds}
                          customSize={{ widthCm: variant.widthCm, heightCm: variant.heightCm }}
                          disabled={variantLocked}
                          showSlider={false}
                          onChange={(size) =>
                            update(index, { widthCm: size.widthCm, heightCm: size.heightCm })
                          }
                        />
                      </div>
                    )}
                    <ErrorText>{errFor('size')}</ErrorText>
                    <ErrorText>{errFor('sheet')}</ErrorText>
                    {duplicateSize && (
                      <ErrorText>
                        Each variant must have a distinct print size — this one clashes with
                        another.
                      </ErrorText>
                    )}

                    {/* Border + number of copies — one row, 50% each. */}
                    <div className={styles.twoCol}>
                      <div className={styles.field}>
                        <label htmlFor={`variant-${key}-border`} className={styles.label}>
                          Border (cm)
                        </label>
                        <Input
                          id={`variant-${key}-border`}
                          type="text"
                          inputMode="numeric"
                          size="bare"
                          inputClassName={styles.input}
                          value={variant.borderCm ? String(variant.borderCm) : ''}
                          disabled={variantLocked}
                          invalid={!!errFor('border')}
                          onChange={(e) => {
                            const borderCm = Number(e.target.value.replace(/[^0-9]/g, '')) || 0
                            const next = { ...variant, borderCm }
                            update(index, { borderCm, ...withDerivedImage(next) })
                          }}
                        />
                        <span className={styles.hint}>
                          min {LIMITED_BORDER_MIN_CM} cm, whole cm
                        </span>
                        <ErrorText>{errFor('border')}</ErrorText>
                      </div>
                      <div className={styles.field}>
                        <label htmlFor={`variant-${key}-copies`} className={styles.label}>
                          Number of copies
                        </label>
                        <Input
                          id={`variant-${key}-copies`}
                          type="text"
                          inputMode="numeric"
                          size="bare"
                          inputClassName={styles.input}
                          value={variant.editionSize ? String(variant.editionSize) : ''}
                          disabled={variantLocked}
                          invalid={!!errFor('editionSize')}
                          onChange={(e) =>
                            update(index, {
                              editionSize: Number(e.target.value.replace(/[^0-9]/g, '')) || 0,
                            })
                          }
                        />
                        <span className={styles.hint}>How many numbered prints exist.</span>
                        <ErrorText>{errFor('editionSize')}</ErrorText>
                      </div>
                    </div>

                    {(() => {
                      const paperLabel =
                        TPS_PAPERS.find((p) => p.id === variant.paperId)?.label ?? variant.paperId
                      const recipe = buildTpsRecipe({
                        widthCm: variant.widthCm,
                        heightCm: variant.heightCm,
                        borderCm: variant.borderCm,
                        sheetWidthCm: variant.sheetWidthCm,
                        sheetHeightCm: variant.sheetHeightCm,
                        paperLabel,
                      })
                      if (!recipe) return null
                      const text = formatTpsRecipe(recipe, {
                        title: variant.name || `Variant ${index + 1}`,
                      })
                      return (
                        <div className={styles.layoutSummary}>
                          {/* Our own convention: height x width. */}
                          <p className={styles.layoutLine}>
                            <strong>Sheet</strong> {formatCm(recipe.sheetHeightCm)} ×{' '}
                            {formatCm(recipe.sheetWidthCm)} cm · <strong>Print</strong>{' '}
                            {formatCm(recipe.expectedImageHeightCm)} ×{' '}
                            {formatCm(recipe.expectedImageWidthCm)} cm · <strong>Borders</strong>{' '}
                            {formatCm(recipe.expectedBorderYCm)} top/bottom,{' '}
                            {formatCm(recipe.expectedBorderXCm)} left/right cm
                          </p>
                          {(() => {
                            // No hint until the rate is in (one request on mount).
                            if (galleryRate === null) return null
                            const margin = estimateVariantMarginCents({
                              widthCm: variant.widthCm,
                              heightCm: variant.heightCm,
                              borderCm: variant.borderCm,
                              sheetWidthCm: variant.sheetWidthCm,
                              sheetHeightCm: variant.sheetHeightCm,
                              artistPriceCents: Math.round(Number(variant.priceEuros ?? 0) * 100),
                              galleryRate,
                            })
                            if (!margin) return null
                            const euros = (c: number) => (c / 100).toFixed(2)
                            return margin.marginCents <= 0 ? (
                              <ErrorText>
                                The paper around the print costs €{euros(margin.absorbedCents)} more
                                to produce than the print alone, which is more than this variant
                                earns. Raise the price or reduce the border.
                              </ErrorText>
                            ) : (
                              <p className={styles.layoutLine}>
                                Gallery keeps €{euros(margin.marginCents)} per print (€
                                {euros(margin.absorbedCents)} of the surrounding paper absorbed).
                              </p>
                            )
                          })()}
                          <details className={styles.recipeDetails}>
                            <summary>Print lab setup</summary>
                            <pre className={styles.recipe}>{text}</pre>
                            <Button
                              type="button"
                              variant="bare"
                              font="dashboard"
                              className={styles.outline}
                              onClick={() => navigator.clipboard?.writeText(text)}
                            >
                              Copy setup
                            </Button>
                          </details>
                        </div>
                      )
                    })()}

                    <div className={`${styles.field} ${styles.priceField}`}>
                      <label htmlFor={`variant-${key}-price`} className={styles.label}>
                        Your price for this variant (&euro;)
                      </label>
                      <div className={styles.money}>
                        <span aria-hidden className={styles.currency}>
                          €
                        </span>
                        <Input
                          id={`variant-${key}-price`}
                          type="text"
                          inputMode="decimal"
                          size="bare"
                          className={styles.moneyField}
                          inputClassName={styles.moneyInput}
                          value={variant.priceEuros ?? ''}
                          // On sale: the admin only (docs/price-lock P1); everyone else reads
                          // it. Name is editable for everyone (see above); every other field
                          // is frozen (size + edition size are materialized).
                          disabled={variantLocked && !isAdmin}
                          placeholder="Add your price here"
                          invalid={!!errFor('price')}
                          onChange={(e) =>
                            update(index, {
                              priceEuros: e.target.value.replace(',', '.').replace(/[^0-9.]/g, ''),
                            })
                          }
                        />
                      </div>
                      <span className={styles.hint}>
                        {variantLocked && isAdmin
                          ? 'The edition is live — you can still adjust the price; every other field is locked.'
                          : 'What you earn per print of this variant'}
                      </span>
                      <ErrorText>{errFor('price')}</ErrorText>
                    </div>

                    {(showUnblock || showReadyToSell || showDelete || showSaveVariant) && (
                      <div className={styles.variantFooter}>
                        {/* Admin shortcut: consume a number of this variant
                        off-platform (gift / artist copy / test) — jumps to the
                        Edition Sales modal preselected on this variant.
                        Gated on `published` (numbers exist), NOT on `isLive`:
                        a published-but-unblocked variant is paused from sale
                        yet can still gift a copy, which is how a gift goes out
                        before the edition is offered to buyers. Matches
                        listGiftableVariants + createOffPlatformOrder, which
                        both check `published` only. */}
                        {isAdmin && variant.published === true && variant.id && (
                          <Button
                            type="button"
                            variant="bare"
                            font="dashboard"
                            className={styles.outline}
                            onClick={() => {
                              window.location.href = `/admin/edition-sales?gift=${variant.id}`
                            }}
                          >
                            Create gift order
                          </Button>
                        )}
                        {/* Off-sale variant (draft or admin-unblocked): put it on sale. */}
                        {showReadyToSell && (
                          <Button
                            type="button"
                            variant="bare"
                            font="dashboard"
                            className={styles.dark}
                            onClick={handleReadyToSell}
                          >
                            Ready to sell
                          </Button>
                        )}
                        {showReadyToSell && readyToSellBlockedBy && (
                          <ErrorText>{readyToSellBlockedBy}</ErrorText>
                        )}
                        {/* Live variant: take it off sale to edit it — admin only. */}
                        {showUnblock && variant.id && (
                          <Button
                            type="button"
                            variant="bare"
                            font="dashboard"
                            className={styles.outline}
                            onClick={() => onUnblockVariant?.(variant.id as string)}
                          >
                            Unblock
                          </Button>
                        )}
                        {showSaveVariant && (
                          <Button
                            type="button"
                            variant="bare"
                            font="dashboard"
                            className={styles.dark}
                            disabled={variantSaving}
                            onClick={() => saveVariant(index)}
                          >
                            {variantSaving
                              ? 'Saving…'
                              : variant.id
                                ? 'Save variant'
                                : 'Save new variant'}
                          </Button>
                        )}
                        {showDelete && (
                          <Button
                            type="button"
                            variant="bare"
                            font="dashboard"
                            className={styles.danger}
                            onClick={() => requestDelete(index)}
                          >
                            Delete variant
                          </Button>
                        )}
                      </div>
                    )}
                    {hasSales && !isLive && (
                      <span className={styles.hint}>
                        This variant is paused from sale, but{' '}
                        {committedCount === 1 ? 'a copy has' : `${committedCount} copies have`}{' '}
                        already been reserved or sold, so it can’t be deleted. Cancel or refund the
                        {committedCount === 1 ? ' order that owns it' : ' orders that own them'} to
                        free {committedCount === 1 ? 'the number' : 'those numbers'}.
                      </span>
                    )}
                    {variantDirty && !variantSaving && (
                      <span className={styles.hint}>
                        {variant.id
                          ? isLive
                            ? 'Unsaved changes. “Save variant” stores this variant’s name and price on their own — no need to save the artwork.'
                            : 'Unsaved changes. “Save variant” stores this variant on its own — no need to save the artwork.'
                          : 'This variant hasn’t been saved yet. “Save new variant” creates it on its own — no need to save the artwork.'}
                      </span>
                    )}
                    {variantJustSaved && <span className={styles.hint}>Saved.</span>}
                    {variantSaveError && <ErrorText>{variantSaveError}</ErrorText>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Adding is bounded only by the max — with per-variant publishing the
          artist can keep adding (and going live with) new variants even after
          earlier ones are on sale. "Apply saved variant" reuses a spec from
          the artist's other artworks instead of retyping it. */}
      {variants.length < MAX_LIMITED_VARIANTS && (
        <div className={styles.addRow}>
          <Button
            type="button"
            variant="bare"
            font="dashboard"
            className={styles.outline}
            onClick={add}
          >
            <Plus size={16} weight="light" aria-hidden />
            Add variant
          </Button>
          {artworkId && (
            <Button
              type="button"
              variant="bare"
              font="dashboard"
              className={styles.outline}
              onClick={openTemplatePicker}
            >
              <ArrowClockwise size={16} weight="light" aria-hidden />
              Apply saved variant
            </Button>
          )}
        </div>
      )}

      {templatePickerOpen && (
        <div className={styles.templatePicker}>
          {templatesLoading ? (
            <span className={styles.hint}>Loading saved variants…</span>
          ) : templatesError ? (
            <ErrorText>{templatesError}</ErrorText>
          ) : templates && templates.length === 0 ? (
            <span className={styles.hint}>
              {templatesReason === 'no-dimensions' ? (
                <>
                  We don&apos;t know this artwork&apos;s dimensions yet, so no saved variant can be
                  sized to it. Upload the image first — then your saved variants will appear here.
                </>
              ) : templatesReason === 'none-saved' ? (
                <>
                  You haven&apos;t saved any variants on your other artworks yet. Once you do,
                  they&apos;ll show up here to reuse instead of retyping them.
                </>
              ) : (
                <>
                  No saved variants match this artwork&apos;s exact proportions. Only variants from
                  artworks with the SAME aspect ratio appear here, so the print size and margins
                  apply identically across the series. Differently-proportioned images need their
                  own variant. (Fixed-sheet variants fit any shape — save one and it will appear for
                  every artwork.)
                </>
              )}
            </span>
          ) : templates ? (
            <SelectDropdown<string>
              options={templates.map((t, i) => {
                const paper = TPS_PAPERS.find((p) => p.id === t.paperId)?.label ?? t.paperId
                // Height × width to one decimal, matching the recipe line on the
                // card. The raw values carry the full float from the aspect
                // derivation (24.3689583077112 cm helps nobody).
                //
                // A FIXED-SHEET template is defined by its SHEET — the image is
                // re-derived for whatever artwork it lands on — so showing the
                // source artwork's print size would describe something this
                // template will not reproduce.
                const size =
                  t.sheetWidthCm && t.sheetHeightCm
                    ? `${formatCm(t.sheetHeightCm)} × ${formatCm(t.sheetWidthCm)} cm sheet`
                    : `${formatCm(t.heightCm)} × ${formatCm(t.widthCm)} cm print`
                return {
                  value: String(i),
                  label: `${t.name} — ${size} · ${paper} · edition of ${t.editionSize} (from “${t.sourceArtworkTitle}”)`,
                }
              })}
              value={''}
              placeholder="Pick a saved variant to apply…"
              onChange={(v) => {
                const t = templates[Number(v)]
                if (t) applyTemplate(t)
              }}
            />
          ) : null}
        </div>
      )}

      {pendingDelete !== null &&
        (() => {
          const label = variants[pendingDelete]?.name?.trim() || 'This variant'
          // Once the server has refused, the modal is no longer a question —
          // it is an answer. Showing "will be deleted straight away" beside
          // "can't be deleted", with a confirm button that can only fail
          // again, is worse than showing nothing.
          const refused = Boolean(deleteError)
          return (
            <ConfirmModal
              title={refused ? `“${label}” can’t be deleted` : 'Delete this variant?'}
              message={
                refused
                  ? deleteError
                  : variants[pendingDelete]?.id
                    ? `“${label}” will be deleted straight away — you don’t need to save the artwork afterwards. Its unsold edition numbers go with it. This can’t be undone.`
                    : `“${label}” was never saved, so removing it just clears it from this form.`
              }
              confirmLabel="Yes, delete it"
              cancelLabel={refused ? 'Close' : 'Cancel'}
              hideConfirm={refused}
              destructive
              busy={deleting}
              onConfirm={confirmDelete}
              onCancel={cancelDelete}
            />
          )
        })()}
    </div>
  )
}
