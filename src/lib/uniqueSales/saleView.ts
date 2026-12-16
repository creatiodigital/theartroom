import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { shortDay } from '@/lib/gallerists/stageLine'

import type { BankTransfer } from './bankTransfer'
import { parsePriceCents } from './piece'
import {
  nextStatuses,
  PHASE_LABELS,
  phaseOf,
  STATUS_LABELS,
  whyNot,
  type DeliveryMethod,
  type SaleFacts,
  type SalePhase,
  type SaleStatus,
} from './sale'

/**
 * What Admin › Sales › Unique pieces receives (docs/unique-sales UQ10, UQ11), client-safe. Built on the
 * server by ./saleRead, which leaves out what this person may not see.
 */

/** Its record in the admin. */
export const UNIQUE_PIECES_PATH = '/admin/unique-pieces'
export const salePath = (id: string) => `${UNIQUE_PIECES_PATH}/sales/${id}`

export type SaleSource = 'inquiry' | 'manual' | 'buy_now'
export const SOURCE_LABELS: Record<SaleSource, string> = {
  inquiry: 'Inquire to buy',
  manual: 'Started by hand',
  buy_now: 'Buy original',
}

export type PaymentMethod = 'bank_transfer' | 'stripe_link'
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'Bank transfer',
  stripe_link: 'Payment link',
}
export const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  value === 'bank_transfer' || value === 'stripe_link'

export type BuyerAddress = {
  line1: string
  line2: string | null
  city: string
  state: string | null
  postalCode: string
}

// ── The shipping charged, as typed ───────────────────────────────────────

export const shippingText = (cents: number | null) =>
  cents === null ? '' : cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)

/** In cents; null when empty; undefined when it isn't an amount. */
export function parseShipping(input: string): number | null | undefined {
  const text = input.trim()
  if (text === '') return null
  return text === '0' ? 0 : (parsePriceCents(text) ?? undefined)
}

// ── Documents ─────────────────────────────────────────────────────────────

/** What the owner uploads. */
export const DOCUMENT_KINDS = [
  { id: 'buyer_invoice', label: 'Buyer’s invoice' },
  { id: 'artist_invoice', label: 'Artist’s invoice' },
  { id: 'other', label: 'Other document' },
] as const
/** What the gallery makes once the buyer has paid (UQ20): the artist prints both for the buyer. */
export const MADE_DOCUMENT_KINDS = [
  { id: 'certificate', label: 'Certificate of authenticity' },
  { id: 'thank_you_letter', label: 'Thank-you letter' },
] as const
export type UploadKind = (typeof DOCUMENT_KINDS)[number]['id']
export type MadeKind = (typeof MADE_DOCUMENT_KINDS)[number]['id']
export type DocumentKind = UploadKind | MadeKind
/** Only what may be uploaded: the gallery's own two are never. */
export const isDocumentKind = (value: unknown): value is UploadKind =>
  DOCUMENT_KINDS.some(({ id }) => id === value)
export const documentLabel = (kind: DocumentKind) =>
  [...DOCUMENT_KINDS, ...MADE_DOCUMENT_KINDS].find(({ id }) => id === kind)?.label ?? 'Document'

/** Under what one request may carry on the server. */
export const DOCUMENT_MAX_BYTES = 4 * 1024 * 1024

export type SaleDocument = { id: string; kind: DocumentKind; name: string; uploadedAt: string }

// ── The list ──────────────────────────────────────────────────────────────

export type SaleRow = {
  id: string
  ref: string
  createdAt: string
  title: string
  artist: string
  source: SaleSource
  /** "Lisbon → Zurich"; only where it goes, for an admin who may not see where it ships from. */
  route: string
  buyerName: string
  buyerEmail: string
  phase: SalePhase
  /** Under the pill: "Bank transfer · offer valid to 18 Dec". */
  detail: string
  totalCents: number
  next: string
  /** It waits for the gallery today: what the list points at first. */
  alert: SaleAlert | null
}
export type SaleAlert = 'offer-ended' | 'pay-artist'

type StepSale = SaleFacts & {
  paymentMethod: string | null
  offerValidUntil: Date | null
  artistAnswerBy: Date | null
  artistRemindedAt: Date | null
}

/** What is said under a sale's status, and what comes next: one line each. */
export function saleLines(
  sale: StepSale,
  now: Date,
): { detail: string; next: string; alert: SaleAlert | null } {
  const phase = phaseOf(sale, now)
  const day = (date: Date | null) => (date ? shortDay(date.toISOString()) : '')
  switch (phase) {
    case 'awaiting_artist':
      return {
        detail: [
          sale.artistAnswerBy && `answer by ${day(sale.artistAnswerBy)}`,
          sale.artistRemindedAt && 'reminded',
        ]
          .filter(Boolean)
          .join(' · '),
        next: 'Wait for the artist’s answer',
        alert: null,
      }
    case 'awaiting_payment': {
      const way = isPaymentMethod(sale.paymentMethod) ? PAYMENT_LABELS[sale.paymentMethod] : null
      const until = sale.offerValidUntil
      const ended = until !== null && until < now
      return {
        detail: [
          way,
          until && (ended ? `offer ended ${day(until)}` : `offer valid to ${day(until)}`),
        ]
          .filter(Boolean)
          .join(' · '),
        next: ended
          ? 'It’s released today unless you extend it'
          : sale.paymentMethod === 'stripe_link'
            ? 'Wait for the payment'
            : 'Mark as paid when it arrives',
        alert: ended ? 'offer-ended' : null,
      }
    }
    case 'return_window':
      return { detail: `Closes ${day(sale.returnsUntil)}`, next: 'Wait', alert: null }
    case 'artist_to_pay':
      return sale.artistInvoiceAt
        ? { detail: 'Invoice received', next: 'Pay the artist', alert: 'pay-artist' }
        : { detail: 'Waiting for their invoice', next: 'Ask for the artist’s invoice', alert: null }
    default: {
      const [to] = nextStatuses(sale)
      return {
        detail: phase === 'shipped' && sale.trackingRef ? `Tracking ${sale.trackingRef}` : '',
        next: to ? (missingFor(sale, to, now) ?? NEXT[to] ?? '') : '',
        alert: null,
      }
    }
  }
}

const NEXT: Partial<Record<SaleStatus, string>> = {
  packing: 'Start the packing',
  ready_for_pickup: 'Mark ready for pickup',
  shipped: 'Mark shipped',
  delivered: 'Mark delivered',
}

/** The same rule as the server's, said as a task. */
function missingFor(sale: SaleFacts, to: SaleStatus, now: Date): string | null {
  const why = whyNot(sale, to, now)
  if (why === null) return null
  // "Add the tracking number first." → "Add the tracking number".
  return why.split(' first')[0].replace(/[.:]$/, '')
}

// ── The record ────────────────────────────────────────────────────────────

export type SaleEventView = {
  id: string
  at: string
  by: string
  message: string
  kind: string
  /** The stage it moved to, if it did. */
  to: SaleStatus | null
}

export type SaleView = SaleRow & {
  status: SaleStatus
  canManage: boolean
  artworkId: string
  facts: {
    deliveryMethod: DeliveryMethod
    riskNote: string | null
    insuranceRef: string | null
    carrier: string | null
    trackingRef: string | null
    trackingUrl: string | null
    shippedAt: string | null
    deliveredAt: string | null
    returnsUntil: string | null
    artistInvoiceAt: string | null
    paidAt: string | null
    artistPaidAt: string | null
  }
  /** Where the owner can take it, and what is in the way. */
  moves: { to: SaleStatus; why: string | null }[]
  /** A parcel's packing, by the artist (UQ19): the checklist, the photos, when it was packed. */
  packing: {
    items: { label: string; checked: boolean }[]
    photos: { id: string; step: 'work' | 'parcel' }[]
    packedAt: string | null
    /** Our insurer approved how it's packed (UQ8): compare with the piece's approved packing. */
    approved: boolean
  } | null
  /** The artist's answer (UQ18): asked, reminded, answered. */
  artistAsk: {
    answerBy: string | null
    remindedAt: string | null
    answer: 'available' | 'not_available' | 'no_answer' | null
    answeredAt: string | null
    /** The day it's packed and ready for pickup: a day, kept at midnight UTC. */
    pickupDate: string | null
  }
  payment: {
    method: PaymentMethod | null
    offerValidUntil: string | null
    linkUrl: string | null
    /** Stripe's own page of the payment, once paid by link. */
    paymentIntentId: string | null
    /** Only for whoever writes to the buyer. Null: not set in Pricing yet. */
    bank?: BankTransfer | null
  }
  money: {
    priceCents: number
    shippingCents: number | null
    vatCents: number | null
    commissionPct: number
    /** The super admin's only: is it the piece's own rate. */
    commissionSource?: 'general' | 'override'
    artistCents: number
    galleryCents: number
    insurancePct: number | null
    insuranceCents: number | null
    keepsCents: number
    /** Null = no cut. `final` from the moment the buyer paid. */
    cut: { gallerist: string; pct: number; cents: number } | null
    cutFinal: boolean
  }
  payout: {
    payableSince: string | null
    /** Connected to Stripe: their share can go there. Otherwise by hand. */
    stripeReady: boolean
    transferId: string | null
    /** A Stripe payment that got no answer: it may have gone out. */
    unanswered: boolean
  }
  buyer: {
    name: string
    email: string
    phone: string | null
    country: string | null
    address: BuyerAddress | null
    deliveryNotes: string | null
  }
  artistPanel: {
    email: string | null
    gallerist: string | null
    addressOnFile: boolean
    /** "Lisbon, Portugal": the super admin only. */
    shipsFrom?: string | null
  }
  piece: {
    imageUrl: string | null
    /** "Oil on linen · 60 × 45 × 3 cm". */
    line: string
    care: { title: string; text: string }[]
    conditionNote: string | null
    conditionPhotos: { index: number; label: string }[]
  }
  documents: SaleDocument[]
  inquiry: { message: string | null; at: string } | null
  events: SaleEventView[]
}

/** The stages as the progress bar draws them, with the day each was reached. */
export function saleSteps(
  sale: Pick<SaleView, 'phase' | 'facts' | 'events'>,
): { label: string; state: 'done' | 'current' | 'future'; when: string | null }[] {
  const inPerson =
    sale.facts.deliveryMethod === 'collect' || sale.facts.deliveryMethod === 'artist_delivers'
  const reached = (status: SaleStatus) => {
    const event = sale.events.find(({ to }) => to === status)
    return event ? shortDay(event.at) : null
  }
  const until = sale.facts.returnsUntil
  const steps: { id: SalePhase | 'delivered'; label: string; when: string | null }[] = [
    {
      id: 'awaiting_artist',
      label: PHASE_LABELS.awaiting_artist,
      when: reached('awaiting_artist'),
    },
    {
      id: 'awaiting_payment',
      label: PHASE_LABELS.awaiting_payment,
      when: reached('awaiting_payment'),
    },
    { id: 'paid', label: PHASE_LABELS.paid, when: reached('paid') },
    { id: 'packing', label: PHASE_LABELS.packing, when: reached('packing') },
    {
      id: 'ready_for_pickup',
      label: PHASE_LABELS.ready_for_pickup,
      when: reached('ready_for_pickup'),
    },
    ...(inPerson
      ? []
      : [{ id: 'shipped' as const, label: PHASE_LABELS.shipped, when: reached('shipped') }]),
    { id: 'delivered', label: STATUS_LABELS.delivered, when: reached('delivered') },
    {
      id: 'return_window',
      label: PHASE_LABELS.return_window,
      when: until && `To ${shortDay(until)}`,
    },
    { id: 'artist_paid', label: PHASE_LABELS.artist_paid, when: reached('artist_paid') },
  ]
  // Nothing is left to do on a paid one; a released one stopped at its first step.
  const at = steps.findIndex(
    ({ id }) => id === (sale.phase === 'artist_to_pay' ? 'artist_paid' : sale.phase),
  )
  return steps.map(({ label, when }, i) => ({
    label,
    when,
    state: sale.phase === 'artist_paid' || i < at ? 'done' : i === at ? 'current' : 'future',
  }))
}

/** The line a transfer needs, ready to paste in an email to the buyer. */
export function transferMessage(
  sale: { ref: string; title: string; totalCents: number; offerValidUntil: string | null },
  bank: BankTransfer,
  iban: string,
): string {
  return [
    `${sale.title}: ${formatDisplayPrice(sale.totalCents)}`,
    `Account: ${bank.accountName}`,
    `IBAN: ${iban}`,
    `BIC: ${bank.bic}`,
    ...(bank.bankName ? [`Bank: ${bank.bankName}`] : []),
    `Reference: ${sale.ref}`,
    ...(sale.offerValidUntil ? [`Valid until ${shortDay(sale.offerValidUntil)}`] : []),
    // PLAN.md, Fraud protection: a false email with another account is the known trick.
    'These details never change by email. If you get others, don’t pay: write to us.',
  ].join('\n')
}
