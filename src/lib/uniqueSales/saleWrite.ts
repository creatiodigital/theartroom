import { randomUUID } from 'node:crypto'

import { Prisma } from '@/generated/prisma'
import { madridDate } from '@/lib/galleristCut/statementsView'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { buildUniqueSaleKey, getPresignedPrivateDownloadUrl, uploadPrivateToR2 } from '@/lib/r2'

import { askAgain } from './artistAnswer'
import type { PickupAddress } from './pickupAddress'
import {
  addDays,
  RETURN_WINDOW_DAYS,
  saleMoney,
  STATUS_LABELS,
  whyNot,
  type DeliveryMethod,
  type SaleFacts,
  type SaleStatus,
} from './sale'
import { saleEvent, signerOf, type Signer } from './saleEvents'
import { sendSaleStage } from './saleMail'
import {
  documentsOf,
  dropFiles,
  fileTypeOf,
  type StoredDocument,
  type StoredPhoto,
} from './saleFiles'
import { endOfDay, isCents, note, parseBuyer, parseDay, parseDelivery } from './saleInput'
import {
  CHANGED,
  closeLink,
  NOT_FOUND,
  releaseSale,
  settlePaid,
  type SaleResult,
} from './salePayment'
import { ROUTE_NOT_COVERED, routeIsCovered } from './saleStart'
import { getSaleTerms } from './saleTerms'
import { documentLabel, DOCUMENT_MAX_BYTES, type UploadKind } from './saleView'

/**
 * What the owner does on a sale's record (docs/unique-sales UQ11): moves it on, fills it in, adds
 * documents and notes. Each one is checked here and written on its timeline. Server only; the caller
 * has asked `canManageOriginalSales`.
 */

type Refusal = Extract<SaleResult, { ok: false }>
const refuse = (status: Refusal['status'], error: string): Refusal => ({ ok: false, status, error })

const STORED = {
  id: true,
  ref: true,
  artworkId: true,
  status: true,
  piece: true,
  deliveryMethod: true,
  riskNote: true,
  insuranceRef: true,
  insurancePct: true,
  carrier: true,
  trackingRef: true,
  trackingUrl: true,
  shippedAt: true,
  paidAt: true,
  returnsUntil: true,
  artistInvoiceAt: true,
  packedAt: true,
  documents: true,
  priceCents: true,
  commissionPct: true,
  shippingCents: true,
  offerValidUntil: true,
  stripePaymentLinkId: true,
  buyerCountry: true,
  updatedAt: true,
  artwork: {
    select: { shipFromAddress: true, user: { select: { pickupAddress: true } } },
  },
} as const satisfies Prisma.UniqueSaleSelect
type StoredSale = Prisma.UniqueSaleGetPayload<{ select: typeof STORED }>

export const factsOf = (
  sale: Pick<
    StoredSale,
    | 'status'
    | 'deliveryMethod'
    | 'riskNote'
    | 'insuranceRef'
    | 'trackingRef'
    | 'returnsUntil'
    | 'artistInvoiceAt'
    | 'packedAt'
    | 'documents'
  >,
): SaleFacts => ({
  status: sale.status as SaleStatus,
  deliveryMethod: sale.deliveryMethod as DeliveryMethod,
  riskNote: sale.riskNote,
  insuranceRef: sale.insuranceRef,
  trackingRef: sale.trackingRef,
  returnsUntil: sale.returnsUntil,
  artistInvoiceAt: sale.artistInvoiceAt,
  hasBuyerInvoice: documentsOf(sale.documents).some(({ kind }) => kind === 'buyer_invoice'),
  packedAt: sale.packedAt,
})

// ── Moving on ─────────────────────────────────────────────────────────────

/** A new ask to the artist (UQ18): new links, a new deadline. The earlier links stop working. */
export async function askArtistAgain(actor: Actor, id: string): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({
    where: { id },
    select: { ref: true, artworkId: true, piece: true },
  })
  if (!sale) return refuse(404, NOT_FOUND)
  const asked = await askAgain(id, await signerOf(actor))
  if (!asked.ok) return refuse(asked.status, asked.error)
  await recordAudit(actor, {
    action: 'sale.ask-artist',
    record: { type: 'artwork', id: sale.artworkId, label: titleOf(sale) },
    details: { sale: sale.ref },
  })
  return { ok: true }
}

/** `from` is the status the owner was looking at: another tab, or Stripe, may have moved it since. */
export async function moveSale(
  actor: Actor,
  id: string,
  input: { from: SaleStatus; to: SaleStatus; deliveredOn?: unknown },
  now = new Date(),
): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: STORED })
  if (!sale) return refuse(404, NOT_FOUND)
  const { from, to } = input
  if (sale.status !== from) return refuse(409, CHANGED)
  const why = whyNot(factsOf(sale), to, now)
  if (why) return refuse(409, why)
  // With the money: ./salePayout.
  if (to === 'artist_paid') return refuse(409, 'Pay the artist from the Artist’s share panel.')

  const result = await (to === 'paid'
    ? markPaidByHand(actor, sale)
    : to === 'released'
      ? releaseSale(sale, await signerOf(actor), 'Released.')
      : step(actor, sale, to, input.deliveredOn, now))
  if (!result.ok) return result
  await recordAudit(actor, {
    action: 'sale.move',
    record: { type: 'artwork', id: sale.artworkId, label: titleOf(sale) },
    details: { sale: `${sale.ref}: ${STATUS_LABELS[from]} → ${STATUS_LABELS[to]}` },
  })
  return result
}

const titleOf = (sale: Pick<StoredSale, 'piece'>) => (sale.piece as { title?: string }).title ?? ''

async function markPaidByHand(actor: Actor, sale: StoredSale): Promise<SaleResult> {
  // A link left open could take a second payment.
  if (sale.stripePaymentLinkId && !(await closeLink(sale.stripePaymentLinkId))) {
    return refuse(
      502,
      'Stripe couldn’t close the payment link, so it can still be paid. Try again.',
    )
  }
  const paid = await settlePaid(
    sale.id,
    await signerOf(actor),
    'Bank transfer received, marked as paid by hand.',
  )
  if (!paid) return refuse(409, CHANGED)
  const { afterPaid } = await import('./saleDocuments')
  await afterPaid(sale.id)
  return { ok: true }
}

/** Packing to Delivered. */
async function step(
  actor: Actor,
  sale: StoredSale,
  to: SaleStatus,
  deliveredOn: unknown,
  now: Date,
): Promise<SaleResult> {
  const data: Prisma.UniqueSaleUncheckedUpdateManyInput = { status: to }
  let message = STATUS_LABELS[to]
  if (to === 'shipped') {
    data.shippedAt = now
    if (sale.trackingRef) message = `Shipped, tracking ${sale.trackingRef}`
  }
  if (to === 'delivered') {
    const today = madridDate(now)
    const day = deliveredOn === undefined ? today : parseDay(deliveredOn)
    const since = sale.shippedAt ?? sale.paidAt
    if (!day || day > today || (since && day < madridDate(since))) {
      return refuse(400, 'Enter the day it was delivered, between the shipment and today.')
    }
    data.deliveredAt = day === today ? now : new Date(`${day}T12:00:00Z`)
    // To the end of its last day.
    data.returnsUntil = addDays(endOfDay(day), RETURN_WINDOW_DAYS)
    message = `Delivered on ${dayText(data.deliveredAt as Date)}. The buyer can return it until ${dayText(data.returnsUntil as Date)}`
  }
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id: sale.id, status: sale.status, updatedAt: sale.updatedAt },
    data,
  })
  if (count === 0) return refuse(409, CHANGED)
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId: sale.id,
      ...saleEvent(await signerOf(actor), 'status', `${message}.`, {
        from: sale.status as SaleStatus,
        to,
      }),
    },
  })
  // The artist and their gallerist hear of each step that concerns them (UQ22).
  if (to === 'ready_for_pickup' || to === 'shipped' || to === 'delivered') {
    await sendSaleStage(sale.id, to)
  }
  return { ok: true }
}

const dayText = (date: Date) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(date)

// ── Filling it in ─────────────────────────────────────────────────────────

const text = (value: unknown, max = 120) => note(value)?.replace(/\s+/g, ' ').slice(0, max) ?? null
const BEFORE_PAYMENT = 'This can’t change after the buyer has paid.'

/**
 * A save from one of the record's panels, key by key; what isn't sent stays. The delivery, its charge
 * and the offer only before the payment: that is what the buyer paid for. The price never.
 */
export async function updateSale(
  actor: Actor,
  id: string,
  input: Record<string, unknown>,
): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: STORED })
  if (!sale) return refuse(404, NOT_FOUND)
  const sent = (key: string) => input[key] !== undefined
  const status = sale.status as SaleStatus
  if (status === 'released' || status === 'refunded') return refuse(409, 'This sale is over.')
  // Before the payment, the artist's answer included (UQ18).
  const waiting = status === 'awaiting_artist' || status === 'awaiting_payment'
  const left = ![
    'awaiting_artist',
    'awaiting_payment',
    'paid',
    'packing',
    'ready_for_pickup',
  ].includes(status)
  const data: Prisma.UniqueSaleUncheckedUpdateManyInput = {}
  const changed: string[] = []

  let country = sale.buyerCountry
  if (sent('buyer')) {
    if (left) return refuse(409, 'The buyer’s details can’t change once the piece has left.')
    const buyer = parseBuyer(input.buyer)
    if (!buyer.ok) return refuse(400, buyer.error)
    Object.assign(data, {
      ...buyer.value,
      buyerAddress: buyer.value.buyerAddress ?? Prisma.DbNull,
    })
    country = buyer.value.buyerCountry
    changed.push('the buyer’s details')
  }

  let method = sale.deliveryMethod as DeliveryMethod
  if (sent('deliveryMethod') || sent('riskNote')) {
    if (!waiting) return refuse(409, BEFORE_PAYMENT)
    const delivery = parseDelivery(
      sent('deliveryMethod') ? input.deliveryMethod : method,
      sent('riskNote') ? input.riskNote : null,
    )
    if (!delivery.ok) return refuse(400, delivery.error)
    if (delivery.value.method !== method) {
      method = delivery.value.method
      const insurancePct = sale.insurancePct ?? (await getSaleTerms()).insurancePct
      if (method === 'courier' && insurancePct === null) {
        return refuse(409, 'Set the insurance rate on originals first, in Sales › Pricing.')
      }
      const money = saleMoney({ ...sale, insurancePct, method })
      data.insurancePct = money.insurancePct
      data.insuranceCents = money.insuranceCents
    }
    data.deliveryMethod = method
    data.riskNote = delivery.value.riskNote
    changed.push('the delivery')
  }
  const origin = (sale.artwork.shipFromAddress ??
    sale.artwork.user.pickupAddress) as PickupAddress | null
  if (
    (sent('buyer') || sent('deliveryMethod')) &&
    !routeIsCovered(method, origin?.country ?? null, country)
  ) {
    return refuse(409, ROUTE_NOT_COVERED)
  }

  if (sent('shippingCents')) {
    if (!waiting) return refuse(409, BEFORE_PAYMENT)
    const cents = input.shippingCents
    if (cents !== null && !isCents(cents)) return refuse(400, 'Enter the shipping charged.')
    if (cents !== sale.shippingCents) {
      if (sale.stripePaymentLinkId) {
        return refuse(409, 'Close the payment link first: it’s for the current total.')
      }
      data.shippingCents = cents
      changed.push('the shipping charged')
    }
  }
  if (sent('offerValidUntil')) {
    if (status === 'awaiting_artist') {
      return refuse(409, 'The offer starts when the artist says it’s available.')
    }
    if (!waiting) return refuse(409, BEFORE_PAYMENT)
    const day = parseDay(input.offerValidUntil)
    if (!day) return refuse(400, 'Enter the day the offer ends.')
    data.offerValidUntil = endOfDay(day)
    changed.push(`the offer, valid to ${dayText(endOfDay(day))}`)
  }

  if (sent('insuranceRef')) {
    if (left) return refuse(409, 'The insurance can’t change once the piece has left.')
    const ref = text(input.insuranceRef)
    if (!ref && status === 'ready_for_pickup' && method === 'courier') {
      return refuse(409, 'A piece ready for pickup keeps its Secursus reference.')
    }
    data.insuranceRef = ref
    changed.push(ref ? `the Secursus reference, ${ref}` : 'the Secursus reference, removed')
  }
  if (sent('trackingRef') || sent('carrier') || sent('trackingUrl')) {
    if (status === 'artist_paid') return refuse(409, 'This sale is done.')
    const ref = sent('trackingRef') ? text(input.trackingRef) : sale.trackingRef
    if (!ref && left && method === 'courier') {
      return refuse(409, 'A shipped piece keeps its tracking number.')
    }
    const url = sent('trackingUrl') ? text(input.trackingUrl, 500) : sale.trackingUrl
    if (url && !/^https:\/\/\S+$/.test(url)) {
      return refuse(400, 'The tracking link starts with https://')
    }
    data.trackingRef = ref
    data.trackingUrl = url
    if (sent('carrier')) data.carrier = text(input.carrier)
    changed.push(ref ? `the tracking, ${ref}` : 'the tracking')
  }
  if (changed.length === 0) return { ok: true }

  const { count } = await prisma.uniqueSale.updateMany({
    where: { id, status, updatedAt: sale.updatedAt },
    data,
  })
  if (count === 0) return refuse(409, CHANGED)
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId: id,
      ...saleEvent(await signerOf(actor), 'details', `Changed ${changed.join('; ')}.`),
    },
  })
  return { ok: true }
}

/** A note of the gallery's own, on the timeline. */
export async function addSaleNote(actor: Actor, id: string, value: unknown): Promise<SaleResult> {
  const message = note(value)
  if (!message) return refuse(400, 'Write a note first.')
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: { id: true } })
  if (!sale) return refuse(404, NOT_FOUND)
  await prisma.uniqueSaleEvent.create({
    data: { saleId: id, ...saleEvent(await signerOf(actor), 'note', message) },
  })
  return { ok: true }
}

// ── Documents ─────────────────────────────────────────────────────────────

/**
 * A new invoice takes the place of the one before, which stays on the record as replaced; the artist's
 * keeps the day the first one arrived.
 */
export async function addSaleDocument(
  actor: Actor,
  id: string,
  kind: UploadKind,
  file: { name: string; bytes: Buffer },
  now = new Date(),
): Promise<SaleResult> {
  return storeSaleDocument(await signerOf(actor), id, kind, file, now)
}

/** The same, signed by whoever adds it: the artist adds their own invoice from their studio (UQ21). */
export async function storeSaleDocument(
  signer: Signer,
  id: string,
  kind: UploadKind,
  file: { name: string; bytes: Buffer },
  now = new Date(),
): Promise<SaleResult> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: STORED })
  if (!sale) return refuse(404, NOT_FOUND)
  const status = sale.status as SaleStatus
  if (status === 'released') return refuse(409, 'This sale is over.')
  if (kind === 'artist_invoice') {
    if (status === 'awaiting_artist' || status === 'awaiting_payment') {
      return refuse(409, 'The buyer hasn’t paid yet.')
    }
    if (status === 'artist_paid') return refuse(409, 'The artist has been paid on this invoice.')
  }
  if (file.bytes.length > DOCUMENT_MAX_BYTES) return refuse(400, 'Keep the file under 4 MB.')
  const type = fileTypeOf(file.bytes)
  if (!type || (kind !== 'other' && type.ext !== 'pdf')) {
    return refuse(
      400,
      kind === 'other' ? 'Upload a PDF, a JPG or a PNG.' : 'Upload the invoice as a PDF.',
    )
  }

  const key = buildUniqueSaleKey(id, type.ext)
  try {
    await uploadPrivateToR2(key, file.bytes, type.mime)
  } catch (error) {
    captureError(error, { flow: 'upload', stage: 'sale-document', extra: { saleId: id } })
    return refuse(502, 'The file couldn’t be stored. Please try again.')
  }

  const before = documentsOf(sale.documents)
  const replaced = kind === 'other' ? [] : before.filter((document) => document.kind === kind)
  const name = (note(file.name) ?? 'document').replace(/\s+/g, ' ').slice(0, 120)
  const documents: StoredDocument[] = [
    ...before.map((document) =>
      replaced.includes(document)
        ? { ...document, kind: 'other' as const, name: `Replaced: ${document.name}` }
        : document,
    ),
    { id: randomUUID(), kind, key, name, uploadedAt: now.toISOString() },
  ]
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id, status, updatedAt: sale.updatedAt },
    data: {
      documents,
      ...(kind === 'artist_invoice' && { artistInvoiceAt: sale.artistInvoiceAt ?? now }),
    },
  })
  if (count === 0) {
    await dropFiles([key])
    return refuse(409, CHANGED)
  }
  const label = documentLabel(kind)
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId: id,
      ...saleEvent(
        signer,
        'document',
        `${label} ${replaced.length > 0 ? 'replaced' : 'added'}: ${name}.`,
      ),
    },
  })
  return { ok: true }
}

/** A signed link to one of the sale's documents, only of these kinds (the artist's page: UQ21). */
export async function saleDocumentUrl(
  id: string,
  documentId: string,
  kinds: readonly string[],
): Promise<string | null> {
  const sale = await prisma.uniqueSale.findUnique({ where: { id }, select: { documents: true } })
  const found = documentsOf(sale?.documents).find(
    (document) => document.id === documentId && kinds.includes(document.kind),
  )
  return found ? getPresignedPrivateDownloadUrl(found.key, found.name) : null
}

/** A signed link, five minutes long, to a document (`id`) or a condition photo (its number). */
export async function saleFileUrl(
  id: string,
  file: { document: string } | { photo: number },
): Promise<string | null> {
  const sale = await prisma.uniqueSale.findUnique({
    where: { id },
    select: { ref: true, documents: true, conditionPhotos: true },
  })
  if (!sale) return null
  if ('document' in file) {
    const found = documentsOf(sale.documents).find((document) => document.id === file.document)
    return found ? getPresignedPrivateDownloadUrl(found.key, found.name) : null
  }
  const photo = ((sale.conditionPhotos ?? []) as StoredPhoto[])[file.photo]
  const ext = photo?.key.split('.').pop()
  return photo
    ? getPresignedPrivateDownloadUrl(photo.key, `${sale.ref}-condition-${file.photo + 1}.${ext}`)
    : null
}
