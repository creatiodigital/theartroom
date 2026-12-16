import { COUNTRY_NAMES } from '@/lib/print-providers/dialCodes'
import { isInquiryAbout, type InquiryAbout } from '@/lib/uniqueSales/publicOriginal'
import { parseDay } from '@/lib/uniqueSales/saleInput'
import { isEmail } from '@/lib/validation'
import { sanitizeLine, sanitizeMultiline } from '@/utils/sanitizeLine'

/**
 * Validate and normalize an inquiry submission.
 *
 * Extracted from the route so the rules are testable without sending mail — the
 * suite must never put a message through Resend, and the interesting cases here
 * are precisely the ones that used to end in an email.
 *
 * Two rules earn their place beyond ordinary shape-checking:
 *
 *  - The three artwork fields are capped. They were omitted from the original
 *    cap block while the other five were covered, and `artworkTitle` reaches the
 *    SUBJECT LINE of two separate emails, so an uncapped value was a way to push
 *    4,000+ characters into a header.
 *  - The honeypot is enforced HERE, server-side. It previously lived only in the
 *    React component, which returns early when the decoy is filled — real
 *    protection against a browser automating the form, none whatsoever against
 *    `curl`, which never runs that code.
 */

export type InquiryInput = {
  /** One "Full name" field, as checkout's (owner, 2026-11-13; was first + last name). */
  fullName: string
  email: string
  phone: string
  message: string
  artworkSlug: string
  artworkTitle: string
  artworkArtist: string
  /** From an original's page: what it is about. Anything unknown is left out. */
  about?: InquiryAbout
  /** An original's inquiry only (docs/unique-sales UQ17): where it would go, and what may help. */
  delivery?: InquiryDelivery
}

export type InquiryDelivery = {
  /** ISO code, from the list of every country. */
  country: string
  /** The city or the postcode, as typed. */
  city: string
  company: string | null
  vatNumber: string | null
  /** YYYY-MM-DD. */
  neededBy: string | null
}

export const NO_COUNTRY = 'Choose the country it goes to.'
export const NO_CITY = 'Enter the city or the postcode.'
const BAD_DATE = 'Enter the date it’s needed by, or leave it empty.'
const DELIVERY_LIMITS = { city: 120, company: 200, vatNumber: 40 } as const

export type InquiryValidation =
  | { ok: true; value: InquiryInput }
  /** `drop` means: answer as if it succeeded, but send nothing. */
  | { ok: false; drop: true }
  | { ok: false; drop?: false; status: number; error: string }

/** Single-line fields, with the cap each one is allowed. */
const LINE_LIMITS = {
  fullName: 200,
  email: 200,
  phone: 32,
  // Previously uncapped, and this one reaches a Subject header.
  artworkSlug: 200,
  artworkTitle: 200,
  artworkArtist: 200,
} as const

const MESSAGE_LIMIT = 4000

/** Fields a person must actually fill in. */
const REQUIRED = ['fullName', 'email', 'phone', 'message'] as const

/**
 * The name as sent. A page opened before the single field shipped still posts `firstName` and
 * `lastName`; joined here so that inquiry is not lost to a 400.
 */
function fullNameOf(body: Record<string, unknown>): unknown {
  if (typeof body.fullName === 'string') return body.fullName
  const parts = [body.firstName, body.lastName]
  if (!parts.every((part) => typeof part === 'string')) return undefined
  return parts.join(' ')
}

export function validateInquiry(body: Record<string, unknown>): InquiryValidation {
  // The decoy is invisible and tab-skipped, so a human never fills it. Checked
  // before anything else: a bot's submission should cost us no further work.
  // Silently dropped rather than rejected — a 400 here just teaches the next
  // attempt which field to leave alone.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return { ok: false, drop: true }
  }

  body = { ...body, fullName: fullNameOf(body) }

  for (const field of REQUIRED) {
    if (typeof body[field] !== 'string') {
      return { ok: false, status: 400, error: 'Invalid request.' }
    }
  }

  // Sanitize BEFORE measuring, so a payload padded with control characters
  // cannot slip past on raw byte count.
  const value: InquiryInput = {
    fullName: sanitizeLine(body.fullName as string),
    email: sanitizeLine(body.email as string),
    phone: sanitizeLine(body.phone as string),
    message: sanitizeMultiline(body.message as string),
    artworkSlug: typeof body.artworkSlug === 'string' ? sanitizeLine(body.artworkSlug) : '',
    artworkTitle: typeof body.artworkTitle === 'string' ? sanitizeLine(body.artworkTitle) : '',
    artworkArtist: typeof body.artworkArtist === 'string' ? sanitizeLine(body.artworkArtist) : '',
    ...(isInquiryAbout(body.about) && { about: body.about }),
  }

  for (const [field, limit] of Object.entries(LINE_LIMITS)) {
    if (value[field as keyof typeof LINE_LIMITS].length > limit) {
      return { ok: false, status: 400, error: 'Input too long.' }
    }
  }
  if (value.message.length > MESSAGE_LIMIT) {
    return { ok: false, status: 400, error: 'Input too long.' }
  }

  // Presence checked after sanitizing: a whitespace-only value smuggled past the
  // client's `required` attribute is empty by the time it matters.
  for (const field of REQUIRED) {
    if (!value[field]) {
      return { ok: false, status: 400, error: 'All fields are required.' }
    }
  }

  // Format checked after sanitizing, so smuggled CRLF cannot reach a header.
  if (!isEmail(value.email)) {
    return { ok: false, status: 400, error: 'Invalid email format' }
  }

  if (value.about !== 'original') return { ok: true, value }
  const delivery = deliveryOf(body)
  if (typeof delivery === 'string') return { ok: false, status: 400, error: delivery }
  return { ok: true, value: { ...value, delivery } }
}

const lineOf = (value: unknown) => (typeof value === 'string' ? sanitizeLine(value).trim() : '')

/** The two the form asks for, then the three it marks optional: empty is null. */
function deliveryOf(body: Record<string, unknown>): InquiryDelivery | string {
  const country = lineOf(body.deliveryCountry).toUpperCase()
  if (!(country in COUNTRY_NAMES)) return NO_COUNTRY
  const city = lineOf(body.deliveryCity)
  if (!city) return NO_CITY
  const company = lineOf(body.company) || null
  const vatNumber = lineOf(body.vatNumber) || null
  const day = lineOf(body.neededBy)
  const neededBy = day ? parseDay(day) : null
  if (day && !neededBy) return BAD_DATE
  const sizes = { city, company: company ?? '', vatNumber: vatNumber ?? '' }
  for (const [field, limit] of Object.entries(DELIVERY_LIMITS)) {
    if (sizes[field as keyof typeof sizes].length > limit) return 'Input too long.'
  }
  return { country, city, company, vatNumber, neededBy }
}
