import { TPS_SUPPORTED_COUNTRIES } from '@/lib/print-providers/printspace/pricing'
import { validateFields } from '@/lib/validation'
import { sanitizeLine, sanitizeMultiline } from '@/utils/sanitizeLine'

import {
  PICKUP_DAYS,
  PICKUP_EXITS,
  PICKUP_LIMITS,
  PICKUP_TIMES,
  pickupFieldValues,
  pickupValidators,
  type PickupAddress,
} from './pickupAddress'

/**
 * The countries an original can be collected in. The owner's own list is still to come (PLAN.md,
 * "The list of accepted artist countries"); until then, the countries prints ship to, its "natural
 * starting point". THE one place to change.
 */
export const PICKUP_COUNTRIES: readonly string[] = TPS_SUPPORTED_COUNTRIES

/**
 * The server's check of a pickup address: a save is a plain POST anyone signed in can write by
 * hand. Returns it clean, with only the known keys and no blank optional ones, or null.
 */
export function parsePickupAddress(input: unknown): PickupAddress | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>

  let refused = false
  const line = (key: keyof PickupAddress, max: number = PICKUP_LIMITS.line): string => {
    const value = raw[key] ?? ''
    if (typeof value !== 'string') {
      refused = true
      return ''
    }
    const clean = sanitizeLine(value)
    if (clean.length > max) refused = true
    return clean
  }

  const notes = typeof raw.accessNotes === 'string' ? sanitizeMultiline(raw.accessNotes) : ''
  if (notes.length > PICKUP_LIMITS.notes) return null

  const days = raw.days
  if (!Array.isArray(days) || days.some((day) => !PICKUP_DAYS.some(({ id }) => id === day))) {
    return null
  }
  const exit = PICKUP_EXITS.find(({ id }) => id === raw.exit)?.id
  if (!exit) return null

  const company = line('company')
  const line2 = line('line2')
  const region = line('region')
  const address: PickupAddress = {
    contactName: line('contactName'),
    ...(company && { company }),
    line1: line('line1'),
    ...(line2 && { line2 }),
    city: line('city'),
    postalCode: line('postalCode'),
    ...(region && { region }),
    country: line('country'),
    phone: line('phone', PICKUP_LIMITS.phone),
    email: line('email'),
    days: PICKUP_DAYS.filter(({ id }) => days.includes(id)).map(({ id }) => id),
    from: line('from'),
    to: line('to'),
    exit,
    vanCanPark: raw.vanCanPark === true,
    ...(notes && { accessNotes: notes }),
  }
  if (refused) return null
  if (!PICKUP_COUNTRIES.includes(address.country)) return null
  if (!PICKUP_TIMES.includes(address.from) || !PICKUP_TIMES.includes(address.to)) return null
  if (Object.keys(validateFields(pickupFieldValues(address), pickupValidators)).length) return null
  return address
}
