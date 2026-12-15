import { originalsSplit } from './originalsPricing'

/**
 * An original's sale (docs/unique-sales UQ9–UQ13), pure and client-safe: its money, its stages, what
 * each stage needs and when the artist's share is payable. The record, the list and the server's
 * checks are the same code.
 */

// ── Stages ────────────────────────────────────────────────────────────────

/**
 * `UniqueSale.status`. Every sale starts by asking its artist (UQ18); on hold comes with the checkout
 * (phase 5), the returns with phase 6.
 */
export const SALE_STATUSES = [
  'awaiting_artist',
  'on_hold',
  'awaiting_payment',
  'paid',
  'packing',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'artist_paid',
  'released',
  'return_requested',
  'refunded',
  'lost_or_damaged',
] as const
export type SaleStatus = (typeof SALE_STATUSES)[number]

export const isSaleStatus = (value: unknown): value is SaleStatus =>
  SALE_STATUSES.includes(value as SaleStatus)

/** Still holds its piece: the piece can't have another sale (released and refunded gave it back). */
export const CLOSED_STATUSES: readonly SaleStatus[] = ['released', 'refunded']
/** Open in the list: somebody still has something to do. */
export const FINISHED_STATUSES: readonly SaleStatus[] = ['artist_paid', 'released', 'refunded']

/** Where a sale stands today: a delivered one moves on by itself when its return window closes. */
export type SalePhase = Exclude<SaleStatus, 'delivered'> | 'return_window' | 'artist_to_pay'

export const PHASE_LABELS: Record<SalePhase, string> = {
  awaiting_artist: 'Artist confirms',
  on_hold: 'On hold',
  awaiting_payment: 'Awaiting payment',
  paid: 'Paid',
  packing: 'Packing',
  ready_for_pickup: 'Ready for pickup',
  shipped: 'Shipped',
  return_window: 'Return window',
  artist_to_pay: 'Artist to pay',
  artist_paid: 'Artist paid',
  released: 'Released',
  return_requested: 'Return requested',
  refunded: 'Refunded',
  lost_or_damaged: 'Lost or damaged',
}

export const PHASE_TONES: Record<SalePhase, 'gray' | 'amber' | 'info' | 'red' | 'green'> = {
  awaiting_artist: 'amber',
  on_hold: 'amber',
  awaiting_payment: 'amber',
  paid: 'info',
  packing: 'info',
  ready_for_pickup: 'info',
  shipped: 'info',
  return_window: 'gray',
  artist_to_pay: 'amber',
  artist_paid: 'green',
  released: 'gray',
  return_requested: 'red',
  refunded: 'gray',
  lost_or_damaged: 'red',
}

/** The statuses as the owner sets them and the timeline names them. */
export const STATUS_LABELS: Record<SaleStatus, string> = {
  ...PHASE_LABELS,
  delivered: 'Delivered',
}

// ── Delivery ──────────────────────────────────────────────────────────────

/** PLAN.md, "The manual option". Only the gallery's courier is insured by the gallery. */
export const DELIVERY_METHODS = [
  { id: 'courier', label: 'Courier, booked and insured by the gallery' },
  { id: 'collect', label: 'The buyer collects it' },
  { id: 'artist_delivers', label: 'The artist delivers it in person' },
  { id: 'artist_ships', label: 'The artist ships it with their own service' },
] as const
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number]['id']

export const isDeliveryMethod = (value: unknown): value is DeliveryMethod =>
  DELIVERY_METHODS.some(({ id }) => id === value)

/** Who carries the risk, proposed for the sale's record: the owner can reword it. */
export const RISK_NOTES: Record<Exclude<DeliveryMethod, 'courier'>, string> = {
  collect: 'The buyer carries the risk from the handover.',
  artist_delivers: 'The artist carries the risk until the handover.',
  artist_ships: 'The artist carries the risk until delivery.',
}

const inPerson = (method: DeliveryMethod) => method === 'collect' || method === 'artist_delivers'

/** It travels as a parcel (UQ19): the artist packs it to the checklist and photographs it. */
export const shipsAsParcel = (method: DeliveryMethod) => !inPerson(method)

// ── Money ─────────────────────────────────────────────────────────────────

/**
 * What a sale freezes. The commission comes out of the price (`originalsSplit`); insuring the parcel
 * is the gallery's cost, out of its commission, so it never touches the artist's share. No courier of
 * the gallery's, no insurance.
 */
export function saleMoney({
  priceCents,
  commissionPct,
  insurancePct,
  method,
}: {
  priceCents: number
  commissionPct: number
  insurancePct: number | null
  method: DeliveryMethod
}) {
  const { commissionCents, artistCents } = originalsSplit(priceCents, commissionPct)
  const pct = method === 'courier' ? insurancePct : null
  // A percentage of the price, rounded as the commission is.
  const insuranceCents = pct === null ? null : originalsSplit(priceCents, pct).commissionCents
  return {
    artistCents,
    galleryCents: commissionCents,
    insurancePct: pct,
    insuranceCents,
    galleryKeepsCents: commissionCents - (insuranceCents ?? 0),
  }
}

/** What the buyer pays. VAT isn't in it until the gestor settles it (Q-U7). */
export const customerTotalCents = (sale: { priceCents: number; shippingCents: number | null }) =>
  sale.priceCents + (sale.shippingCents ?? 0)

// ── What a stage needs ────────────────────────────────────────────────────

export type SaleFacts = {
  status: SaleStatus
  deliveryMethod: DeliveryMethod
  riskNote: string | null
  insuranceRef: string | null
  trackingRef: string | null
  returnsUntil: Date | null
  artistInvoiceAt: Date | null
  hasBuyerInvoice: boolean
  /** The artist marked it as packed, the checklist ticked and the photos in (UQ19). */
  packedAt: Date | null
}

/** Where the owner can take it from here. */
export function nextStatuses(sale: Pick<SaleFacts, 'status' | 'deliveryMethod'>): SaleStatus[] {
  switch (sale.status) {
    // Only the artist's Yes moves it on (./artistAnswer); the owner can release it meanwhile.
    case 'awaiting_artist':
      return ['released']
    case 'awaiting_payment':
      return ['paid', 'released']
    case 'paid':
      return ['packing']
    case 'packing':
      return ['ready_for_pickup']
    case 'ready_for_pickup':
      return [inPerson(sale.deliveryMethod) ? 'delivered' : 'shipped']
    case 'shipped':
      return ['delivered']
    case 'delivered':
      return ['artist_paid']
    default:
      return []
  }
}

const filled = (text: string | null) => Boolean(text?.trim())

/** Why the sale can't go there now, to show as it is; null when it can. */
export function whyNot(sale: SaleFacts, to: SaleStatus, now: Date): string | null {
  if (!nextStatuses(sale).includes(to)) {
    return `A sale can’t go from ${STATUS_LABELS[sale.status]} to ${STATUS_LABELS[to]}.`
  }
  const courier = sale.deliveryMethod === 'courier'
  if (to === 'paid' && !courier && !filled(sale.riskNote)) {
    return 'Write who carries the risk of the delivery first.'
  }
  if (to === 'ready_for_pickup' && shipsAsParcel(sale.deliveryMethod) && !sale.packedAt) {
    return 'Wait for the artist to mark it as packed first, with its photos.'
  }
  if (to === 'ready_for_pickup' && courier && !filled(sale.insuranceRef)) {
    return 'Add the Secursus reference first: no original ships uninsured.'
  }
  if (to === 'shipped' && courier && !filled(sale.trackingRef)) {
    return 'Add the tracking number first.'
  }
  const leaves = to === 'shipped' || (to === 'delivered' && sale.status === 'ready_for_pickup')
  if (leaves && !sale.hasBuyerInvoice) {
    return 'Upload the buyer’s invoice first: the piece travels with it.'
  }
  if (to === 'artist_paid') {
    if (sale.returnsUntil === null || sale.returnsUntil > now) {
      return 'The buyer’s return window hasn’t closed yet.'
    }
    if (sale.artistInvoiceAt === null) return 'Upload the artist’s invoice first.'
  }
  return null
}

// ── Paying the artist ─────────────────────────────────────────────────────

export const RETURN_WINDOW_DAYS = 14
/** How long an offer stands; unpaid, it then ends by itself (PLAN.md, "from inquiry to payment"). */
export const OFFER_DAYS = 5

export const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * 86_400_000)

/**
 * Since when the artist's share is payable, and the gallerist's cut counts: the later of the return
 * window closing and the artist's invoice. Null while either is missing, and for a sale that isn't
 * standing (released, returned, refunded).
 */
export function payableAt(
  sale: Pick<SaleFacts, 'status' | 'returnsUntil' | 'artistInvoiceAt'>,
  now: Date,
): Date | null {
  if (sale.status !== 'delivered' && sale.status !== 'artist_paid') return null
  const { returnsUntil, artistInvoiceAt } = sale
  if (!returnsUntil || !artistInvoiceAt || returnsUntil > now) return null
  return returnsUntil > artistInvoiceAt ? returnsUntil : artistInvoiceAt
}

// ── The list ──────────────────────────────────────────────────────────────

export const phaseOf = (sale: Pick<SaleFacts, 'status' | 'returnsUntil'>, now: Date): SalePhase =>
  sale.status !== 'delivered'
    ? sale.status
    : sale.returnsUntil !== null && sale.returnsUntil <= now
      ? 'artist_to_pay'
      : 'return_window'

/** The tabs after To approve, in the board's order (AdminUniqueSales). */
export const SALE_TABS = [
  { id: 'open', label: 'All open' },
  { id: 'artist-confirms', label: 'Artist confirms' },
  { id: 'on-hold', label: 'On hold' },
  { id: 'awaiting-payment', label: 'Awaiting payment' },
  { id: 'packing', label: 'Packing' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'return-window', label: 'Return window' },
  { id: 'artist-to-pay', label: 'Artist to pay' },
  { id: 'returns', label: 'Returns' },
  { id: 'released', label: 'Released' },
  { id: 'done', label: 'Done' },
] as const
export type SaleTab = (typeof SALE_TABS)[number]['id']

const TAB_OF: Record<SalePhase, Exclude<SaleTab, 'open'>> = {
  awaiting_artist: 'artist-confirms',
  on_hold: 'on-hold',
  awaiting_payment: 'awaiting-payment',
  // The board has no tab for these two: the piece is being packed until the courier has it.
  paid: 'packing',
  packing: 'packing',
  ready_for_pickup: 'packing',
  shipped: 'shipped',
  return_window: 'return-window',
  artist_to_pay: 'artist-to-pay',
  return_requested: 'returns',
  refunded: 'returns',
  lost_or_damaged: 'returns',
  released: 'released',
  artist_paid: 'done',
}
export const tabOf = (phase: SalePhase) => TAB_OF[phase]

/** UP-0001, UP-0002… */
export const refOf = (number: number) => `UP-${String(number).padStart(4, '0')}`
