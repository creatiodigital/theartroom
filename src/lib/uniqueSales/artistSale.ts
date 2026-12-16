import { madridDate } from '@/lib/galleristCut/statementsView'
import prisma from '@/lib/prisma'

import { closedFor, deadlineText } from './artistAnswer'
import {
  packingMissing,
  PACKING_PHOTO_STEPS,
  saleChecklist,
  type PackingPhotoStep,
} from './packingChecklist'
import { photoIdOf } from './packingStore'
import { addDays, shipsAsParcel, type DeliveryMethod, type SaleStatus } from './sale'
import { documentsOf } from './saleFiles'

/**
 * An original's sale as its artist sees it (docs/unique-sales UQ19, UQ21): in Studio › Sales, and by
 * whoever views the studio as them. What they receive, what to do next and by when; never the buyer,
 * where it goes, the pickup address, the price's split or a gallerist's cut. Server only.
 */

export type ArtistStage =
  | 'confirm'
  | 'awaiting_payment'
  | 'pack'
  | 'packed'
  | 'ready_for_pickup'
  | 'on_its_way'
  | 'delivered'
  | 'paid'
  | 'canceled'

/** Packing photos as stored: `UniqueSale.packingPhotos`. */
export type StoredPackingPhoto = { step: PackingPhotoStep; key: string; uploadedAt: string }
export const packingPhotosOf = (stored: unknown): StoredPackingPhoto[] =>
  Array.isArray(stored) ? (stored as StoredPackingPhoto[]) : []

/** What the artist downloads: the gallery's two documents, never an invoice with the buyer on it. */
export const ARTIST_DOCUMENTS = ['certificate', 'thank_you_letter'] as const

/** A day kept at midnight UTC, as typed: "Friday, December 18". */
export const dayText = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date)

/** A moment, in the gallery's day: "December 18". */
export const madridDay = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    month: 'long',
    day: 'numeric',
  }).format(date)

type StageFacts = {
  status: string
  deliveryMethod: string
  packedAt: Date | null
}

export function artistStage({ status, deliveryMethod, packedAt }: StageFacts): ArtistStage {
  switch (status as SaleStatus) {
    case 'awaiting_artist':
    case 'on_hold':
      return 'confirm'
    case 'awaiting_payment':
      return 'awaiting_payment'
    case 'paid':
    case 'packing':
      return shipsAsParcel(deliveryMethod as DeliveryMethod) && packedAt ? 'packed' : 'pack'
    case 'ready_for_pickup':
      return 'ready_for_pickup'
    case 'shipped':
      return 'on_its_way'
    case 'delivered':
      return 'delivered'
    case 'artist_paid':
      return 'paid'
    default:
      return 'canceled'
  }
}

export const ARTIST_SALE_SELECT = {
  id: true,
  ref: true,
  createdAt: true,
  status: true,
  piece: true,
  artworkId: true,
  artistUserId: true,
  artistCents: true,
  artistAskedAt: true,
  artistAnswerBy: true,
  artistAnswer: true,
  pickupDate: true,
  deliveryMethod: true,
  packingChecked: true,
  packingPhotos: true,
  packedAt: true,
  documents: true,
  deliveredAt: true,
  returnsUntil: true,
  artistInvoiceAt: true,
  artistPaidAt: true,
  artwork: {
    select: {
      imageUrl: true,
      packingPlan: true,
      packingPhotoKeys: true,
      packingApprovedAt: true,
    },
  },
} as const
export type StoredArtistSale = NonNullable<Awaited<ReturnType<typeof readStored>>>
type Stored = StoredArtistSale
const readStored = (id: string) =>
  prisma.uniqueSale.findUnique({ where: { id }, select: ARTIST_SALE_SELECT })

export type ArtistSaleRow = {
  id: string
  ref: string
  title: string
  year: string | null
  imageUrl: string | null
  stage: ArtistStage
  /** "Confirm by December 17", "Pack by Friday, December 18", "Paid"… */
  stageLabel: string
  artistCents: number
  /** What to do now, in one line; empty when nothing. */
  next: string
  /** It waits for the artist: shown first. */
  theirTurn: boolean
}

export function artistSaleRow(sale: Stored, now: Date): ArtistSaleRow {
  const piece = sale.piece as { title?: string; year?: string | null }
  const stage = artistStage(sale)
  const pickup = sale.pickupDate ? dayText(sale.pickupDate) : null
  const parcel = shipsAsParcel(sale.deliveryMethod as DeliveryMethod)
  const asked = sale.artistAskedAt ? closedFor(sale, sale.artistAskedAt, now) === null : false
  const label: Record<ArtistStage, string> = {
    confirm: sale.artistAnswerBy ? `Confirm by ${madridDay(sale.artistAnswerBy)}` : 'Confirm',
    awaiting_payment: 'Awaiting payment',
    pack: pickup ? `${parcel ? 'Pack' : 'Ready'} by ${pickup}` : 'Pack it',
    packed: 'Packed',
    ready_for_pickup: 'Ready for pickup',
    on_its_way: 'On its way',
    delivered: 'Delivered',
    paid: 'Paid',
    canceled: 'Didn’t go ahead',
  }
  const next: Record<ArtistStage, string> = {
    confirm: asked
      ? `Tell us whether it’s still available, by ${deadlineText(sale.artistAnswerBy as Date)}.`
      : '',
    awaiting_payment: 'Keep it ready: we’ll write as soon as the buyer has paid.',
    pack: parcel
      ? 'Pack it, tick the list and add the photos, then press It’s packed.'
      : `Keep it ready${pickup ? ` for ${pickup}` : ''}: we’ll tell you how it’s handed over.`,
    packed: 'We check the photos, then book its pickup.',
    ready_for_pickup:
      sale.deliveryMethod === 'courier'
        ? `The courier collects it${pickup ? ` on ${pickup}` : ''}. Ask for their receipt.`
        : 'Hand it over as we agreed with you.',
    on_its_way: '',
    delivered: sale.artistInvoiceAt
      ? `We pay you after ${sale.returnsUntil ? madridDay(sale.returnsUntil) : 'the return window'}.`
      : 'Upload your invoice for what you receive.',
    paid: '',
    canceled: '',
  }
  return {
    id: sale.id,
    ref: sale.ref,
    title: piece.title ?? '',
    year: piece.year ?? null,
    imageUrl: sale.artwork.imageUrl,
    stage,
    stageLabel: label[stage],
    artistCents: sale.artistCents,
    next: next[stage],
    theirTurn:
      (stage === 'confirm' && asked) ||
      stage === 'pack' ||
      (stage === 'delivered' && !sale.artistInvoiceAt),
  }
}

/** Their sales, theirs first, then the newest. */
export async function listArtistOriginalSales(
  artistUserId: string,
  now = new Date(),
): Promise<ArtistSaleRow[]> {
  const sales = await prisma.uniqueSale.findMany({
    where: { artistUserId },
    orderBy: { createdAt: 'desc' },
    select: ARTIST_SALE_SELECT,
  })
  const rows = sales.map((sale) => artistSaleRow(sale, now))
  return [...rows.filter((row) => row.theirTurn), ...rows.filter((row) => !row.theirTurn)]
}

export type ArtistSaleView = ArtistSaleRow & {
  /** How it leaves the studio, in their words. */
  leaves: string
  ask: { open: boolean; answerBy: string | null; firstDay: string }
  pickup: {
    /** YYYY-MM-DD, or null before the artist gave it. */
    date: string | null
    text: string | null
    /** Until it's ready for pickup. */
    changeable: boolean
    firstDay: string
  }
  /** For a parcel, once paid. */
  packing: {
    items: { id: string; label: string; checked: boolean }[]
    photos: { id: string; step: PackingPhotoStep }[]
    steps: typeof PACKING_PHOTO_STEPS
    missing: string[]
    packedAt: string | null
    editable: boolean
    /** The packing our insurer approved (UQ8): pack it that way. Its photos are links to the artwork's own. */
    approved: { plan: string | null; photos: string[] } | null
  } | null
  documents: { id: string; kind: (typeof ARTIST_DOCUMENTS)[number]; name: string }[]
  invoice: { canUpload: boolean; uploadedAt: string | null }
  paidAt: string | null
}

const LEAVES: Record<DeliveryMethod, string> = {
  courier: 'Our courier collects it from your pickup address. We book it and insure it.',
  collect: 'The buyer collects it from you.',
  artist_delivers: 'You deliver it in person.',
  artist_ships: 'You ship it with your own service.',
}

/** One sale of this artist's, or null: a sale of someone else's is as good as none. */
export async function readArtistOriginalSale(
  artistUserId: string,
  saleId: string,
  now = new Date(),
): Promise<ArtistSaleView | null> {
  const sale = await readStored(saleId)
  if (!sale || sale.artistUserId !== artistUserId) return null
  const row = artistSaleRow(sale, now)
  const status = sale.status as SaleStatus
  const method = sale.deliveryMethod as DeliveryMethod
  const firstDay = madridDate(addDays(now, 1))
  const asked = sale.artistAskedAt ? closedFor(sale, sale.artistAskedAt, now) === null : false

  const paidOn = ['paid', 'packing', 'ready_for_pickup', 'shipped', 'delivered', 'artist_paid']
  const approved = sale.artwork.packingApprovedAt !== null
  const items = saleChecklist(sale)
  const photos = packingPhotosOf(sale.packingPhotos)
  const editable = (status === 'paid' || status === 'packing') && sale.packedAt === null

  return {
    ...row,
    leaves: LEAVES[method],
    ask: {
      open: asked,
      answerBy: sale.artistAnswerBy ? deadlineText(sale.artistAnswerBy) : null,
      firstDay,
    },
    pickup: {
      date: sale.pickupDate?.toISOString().slice(0, 10) ?? null,
      text: sale.pickupDate ? dayText(sale.pickupDate) : null,
      changeable: ['awaiting_payment', 'paid', 'packing'].includes(status),
      firstDay,
    },
    packing:
      shipsAsParcel(method) && paidOn.includes(status)
        ? {
            items: items.map(({ id, label }) => ({
              id,
              label,
              checked: sale.packingChecked.includes(id),
            })),
            photos: photos.map(({ key, step }) => ({ id: photoIdOf(key), step })),
            steps: PACKING_PHOTO_STEPS,
            missing: packingMissing({ items, checked: sale.packingChecked, photos }),
            packedAt: sale.packedAt?.toISOString() ?? null,
            editable,
            approved: approved
              ? {
                  plan: sale.artwork.packingPlan,
                  photos: sale.artwork.packingPhotoKeys.map(
                    (key) => `/api/artworks/${sale.artworkId}/packing?photo=${photoIdOf(key)}`,
                  ),
                }
              : null,
          }
        : null,
    documents: documentsOf(sale.documents)
      .filter(({ kind }) => (ARTIST_DOCUMENTS as readonly string[]).includes(kind))
      .map(({ id, kind, name }) => ({
        id,
        kind: kind as (typeof ARTIST_DOCUMENTS)[number],
        name,
      })),
    invoice: {
      canUpload: status === 'shipped' || status === 'delivered',
      uploadedAt: sale.artistInvoiceAt?.toISOString() ?? null,
    },
    paidAt: status === 'artist_paid' ? (sale.artistPaidAt?.toISOString() ?? null) : null,
  }
}
