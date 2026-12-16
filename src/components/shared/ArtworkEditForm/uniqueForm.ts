import { formatEuros } from '@/lib/artwork/onSale'
import { coverFrom, type InsurerCover } from '@/lib/uniqueSales/insurer'
import {
  INVALID_PRICE,
  parsePriceCents,
  readAnswers,
  splitCondition,
  uniqueSteps,
  writeAnswers,
  type CareAnswers,
  type Condition,
  type PackingType,
  type UniqueStep,
} from '@/lib/uniqueSales/piece'
import type { UniquePieceView } from '@/lib/uniqueSales/pieceView'
import {
  pickupFieldValues,
  pickupFormFrom,
  pickupValidators,
  type PickupField,
  type PickupForm,
} from '@/lib/uniqueSales/pickupAddress'
import { validateFields } from '@/lib/validation'

/**
 * "Sell as unique piece" as the editor holds it (docs/unique-sales UQ4). A part is null for whoever
 * may not change it: the server never sent it, so it can't be shown or sent back.
 */
export type UniqueForm = {
  enabled: boolean
  /** As typed. */
  price: string
  packingType: PackingType | null
  answers: CareAnswers
  condition: Condition | null
  conditionNote: string
  /** How it's packed: asked of the pieces whose packing our insurer approves. */
  packingPlan: string
  /** The artist and the super admin only. */
  ships: { from: 'profile' | 'other'; address: PickupForm } | null
  /** The super admin only. */
  override: { on: boolean; pct: string; note: string } | null
  /** The Art Room only (`original.control`). */
  control: { status: string; buyNowShown: boolean } | null
}

export const NO_UNIQUE_FORM: UniqueForm = {
  enabled: false,
  price: '',
  packingType: null,
  answers: { chosen: [], notes: {} },
  condition: null,
  conditionNote: '',
  packingPlan: '',
  ships: null,
  override: null,
  control: null,
}

export function uniqueFormFrom(view: UniquePieceView | null | undefined): UniqueForm {
  if (!view) return NO_UNIQUE_FORM
  const { answers, condition } = splitCondition(readAnswers(view.displayCare))
  return {
    enabled: view.enabled,
    price: view.priceCents === null ? '' : String(view.priceCents / 100),
    packingType: view.packingType,
    answers,
    condition,
    conditionNote: view.conditionNote ?? '',
    packingPlan: view.packing.plan ?? '',
    ships: view.addressForm
      ? {
          from: view.shipFromAddress ? 'other' : 'profile',
          address: pickupFormFrom(
            view.shipFromAddress ?? null,
            view.addressForm.contact,
            view.addressForm.countries,
          ),
        }
      : null,
    override: view.override
      ? {
          on: view.override.pct !== null,
          pct: view.override.pct === null ? '' : String(view.override.pct),
          note: view.override.note ?? '',
        }
      : null,
    control: view.canControl ? { status: view.status, buyNowShown: view.buyNowShown } : null,
  }
}

/** "12.5" or "12,5"; null when it isn't a number. The server judges the range. */
export const parsePct = (text: string): number | null => {
  const clean = text.replace(/[%\s]/g, '').replace(',', '.')
  return /^\d{1,3}(\.\d)?$/.test(clean) && Number(clean) <= 100 ? Number(clean) : null
}

type UniquePayload = { enabled: boolean; displayCare?: string[]; [key: string]: unknown }

/** The save's `unique` part. Off, only that: what was filled in stays for when it's on again. */
export function uniquePayload(form: UniqueForm): UniquePayload {
  if (!form.enabled) return { enabled: false }
  const { answers, condition, ships, override, control } = form
  return {
    enabled: true,
    // Text that isn't a price goes as it is, for the server to refuse: never as "no price".
    priceCents: form.price.trim() ? (parsePriceCents(form.price) ?? form.price) : null,
    packingType: form.packingType,
    displayCare: writeAnswers({
      ...answers,
      chosen: [...answers.chosen, ...(condition ? [condition] : [])],
    }),
    conditionNote: form.conditionNote,
    packingPlan: form.packingPlan,
    ...(ships && { shipFromAddress: ships.from === 'other' ? ships.address : null }),
    ...(override && {
      // Empty means the general rate applies.
      commissionPctOverride:
        override.on && override.pct.trim() ? (parsePct(override.pct) ?? override.pct) : null,
      commissionOverrideNote: override.note,
    }),
    ...(control && { originalStatus: control.status, buyNowShown: control.buyNowShown }),
  }
}

export type UniqueField = 'price' | 'pct' | PickupField

/** What a Save would refuse, by field. Anything left empty is for the checklist, not an error. */
export function uniqueErrors(form: UniqueForm): Partial<Record<UniqueField, string>> {
  if (!form.enabled) return {}
  const { price, override, ships } = form
  return {
    ...(price.trim() && parsePriceCents(price) === null && { price: INVALID_PRICE }),
    ...(override?.on &&
      override.pct.trim() &&
      parsePct(override.pct) === null && {
        pct: 'Enter a percentage from 0 to 100, with one decimal at most.',
      }),
    ...(ships?.from === 'other' &&
      validateFields(pickupFieldValues(ships.address), pickupValidators)),
  }
}

/** The rate as the form stands: the super admin's typed one, or the one the server says applies. */
export function rateNow(form: UniqueForm, view: UniquePieceView): UniqueRate {
  if (!form.override) return { pct: view.commissionPct, source: view.commissionSource }
  const own = form.override.on ? parsePct(form.override.pct) : null
  return own === null
    ? { pct: view.generalPct ?? null, source: 'general' }
    : { pct: own, source: 'piece' }
}
export type UniqueRate = { pct: number | null; source: 'general' | 'piece' }

/** The country it ships from as the form stands; null for whoever may not know, or with none yet. */
export const countryNow = (form: UniqueForm, view: UniquePieceView): string | null =>
  (form.ships?.from === 'other' ? form.ships.address.country : view.pickupPlace?.country) || null

/** What our insurer covers from there; null while there is nothing to say. */
export function coverNow(form: UniqueForm, view: UniquePieceView): InsurerCover | null {
  if (!form.ships) return view.uninsured ? 'none' : null
  const country = countryNow(form, view)
  return country === null ? null : coverFrom(country)
}

/** "€1,450", "€1,087.50". */
export const euros = (cents: number) => formatEuros(cents).replace(/\.00$/, '')

const number = (text: string): number | null => {
  const value = Number(text.trim().replace(',', '.'))
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null
}

/** The checklist as the form stands, saved or not (the server checks what is stored). */
export const stepsNow = (
  form: UniqueForm,
  view: UniquePieceView,
  piece: {
    artworkType: string
    technique: string
    heightCm: string
    widthCm: string
    depthCm: string
    weightKg: string
  },
): UniqueStep[] =>
  uniqueSteps({
    artworkType: piece.artworkType,
    termsAccepted: view.termsAccepted,
    pickup: view.pickup,
    priceCents: parsePriceCents(form.price),
    materials: piece.technique,
    heightCm: number(piece.heightCm),
    widthCm: number(piece.widthCm),
    depthCm: number(piece.depthCm),
    weightKg: number(piece.weightKg),
    packingType: form.packingType,
    answers: form.answers,
    condition: form.condition,
    conditionNote: form.conditionNote,
    views: view.views,
    packingPlan: form.packingPlan,
    packingPhotos: view.packing.photos.length,
  })
