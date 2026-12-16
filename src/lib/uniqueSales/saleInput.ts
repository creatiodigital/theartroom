import { isEmail } from '@/lib/validation'
import { COUNTRY_NAMES } from '@/lib/print-providers/dialCodes'
import { sanitizeLine, sanitizeMultiline } from '@/utils/sanitizeLine'

import { isDeliveryMethod, RISK_NOTES, type DeliveryMethod } from './sale'
import { isPaymentMethod, type BuyerAddress, type PaymentMethod } from './saleView'

/**
 * What the sale's forms send (docs/unique-sales UQ11), cleaned and checked: the buyer, the delivery
 * and the amounts. Server only; nothing here decides who may send it.
 */

export type Buyer = {
  buyerName: string
  buyerEmail: string
  buyerPhone: string | null
  buyerCountry: string | null
  buyerAddress: BuyerAddress | null
  deliveryNotes: string | null
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }
const no = (error: string) => ({ ok: false as const, error })

const NOTE_MAX = 1000
const line = (value: unknown, max = 200) =>
  typeof value === 'string' ? sanitizeLine(value).trim().slice(0, max) : ''
export const note = (value: unknown) =>
  typeof value === 'string' ? sanitizeMultiline(value).trim().slice(0, NOTE_MAX) || null : null

export function parseBuyer(input: unknown): Parsed<Buyer> {
  const raw = (input ?? {}) as Record<string, unknown>
  const name = line(raw.name)
  const email = line(raw.email)
  if (!name) return no('Enter the buyer’s name.')
  if (!isEmail(email)) return no('Enter the buyer’s email.')
  const country = line(raw.country, 2).toUpperCase()
  if (country && !(country in COUNTRY_NAMES)) return no('Choose the buyer’s country.')

  const sent = (raw.address ?? {}) as Record<string, unknown>
  const address = {
    line1: line(sent.line1),
    line2: line(sent.line2) || null,
    city: line(sent.city),
    state: line(sent.state) || null,
    postalCode: line(sent.postalCode, 20),
  }
  const begun = Object.values(address).some(Boolean)
  if (begun && (!address.line1 || !address.city || !country)) {
    return no('The address needs at least the street, the city and the country.')
  }
  return {
    ok: true,
    value: {
      buyerName: name,
      buyerEmail: email,
      buyerPhone: line(raw.phone, 32) || null,
      buyerCountry: country || null,
      buyerAddress: begun ? address : null,
      deliveryNotes: note(raw.deliveryNotes),
    },
  }
}

/** An amount in cents: 0 or more, under a million euros. */
export const isCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 100_000_000

export type Delivery = { method: DeliveryMethod; riskNote: string | null }

/** Without the gallery's courier, who carries the risk is always written: the usual line, unless reworded. */
export function parseDelivery(method: unknown, riskNote: unknown): Parsed<Delivery> {
  if (!isDeliveryMethod(method)) return no('Choose how the piece is delivered.')
  return {
    ok: true,
    value: {
      method,
      riskNote: method === 'courier' ? null : (note(riskNote) ?? RISK_NOTES[method]),
    },
  }
}

export function parsePaymentMethod(value: unknown): Parsed<PaymentMethod> {
  return isPaymentMethod(value) ? { ok: true, value } : no('Choose how the buyer pays.')
}

/** "2026-12-21" as a day, or null. */
export function parseDay(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T12:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value
}
/** The end of that day: an offer, or a return window, is never cut short. */
export const endOfDay = (day: string) => new Date(`${day}T23:59:59Z`)
