import sharp from 'sharp'

import type { Actor } from '@/lib/gallerists/actor'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { buildUniqueSaleKey, getR2ObjectBuffer, uploadPrivateToR2 } from '@/lib/r2'

import { answerSale } from './artistAnswer'
import { dayText, packingPhotosOf, type StoredPackingPhoto } from './artistSale'
import {
  isPackingPhotoStep,
  packingMissing,
  PACKING_PHOTO_STEPS,
  saleChecklist,
} from './packingChecklist'
import { photoIdOf } from './packingStore'
import { shipsAsParcel, type DeliveryMethod } from './sale'
import { saleEvent, type Signer } from './saleEvents'
import { dropFiles } from './saleFiles'
import { parseDay } from './saleInput'
import type { SaleResult } from './salePayment'
import { storeSaleDocument } from './saleWrite'

/**
 * What the artist does on their sale's page (docs/unique-sales UQ18, UQ19, UQ21), or whoever views
 * their studio as them: answer, give or change the pickup day, pack it to the checklist with its
 * photos, upload their invoice. The caller has checked the sale is this artist's. Server only.
 */

type Refusal = Extract<SaleResult, { ok: false }>
const refuse = (status: Refusal['status'], error: string): Refusal => ({ ok: false, status, error })

const NOT_FOUND = 'This sale isn’t there any more.'
const CHANGED = 'This sale changed in another tab. Reload the page.'
const PACKED = 'It’s marked as packed. Write to us if something has to change.'

/** Who signs the timeline: the artist, or the person acting for them, by their own name. */
export async function studioSigner(actor: Actor, artistUserId: string): Promise<Signer> {
  const { person } = actor
  const row = await prisma.user.findUnique({
    where: { id: person.id },
    select: { name: true, lastName: true },
  })
  const name = row ? `${row.name} ${row.lastName}`.trim() : person.name
  if (person.id === artistUserId) return { actor: `artist:${person.id}`, actorName: name }
  return {
    actor: `${person.role === 'gallerist' ? 'gallerist' : 'admin'}:${person.id}`,
    actorName: name,
  }
}

const readSale = (saleId: string) =>
  prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: {
      status: true,
      piece: true,
      artistAskedAt: true,
      deliveryMethod: true,
      pickupDate: true,
      packingChecked: true,
      packingPhotos: true,
      packedAt: true,
      updatedAt: true,
      artwork: { select: { packingApprovedAt: true } },
    },
  })
type Sale = NonNullable<Awaited<ReturnType<typeof readSale>>>

const checklistOf = (sale: Sale) => saleChecklist(sale)

/** While it's paid and not yet marked as packed, for a parcel. */
function packingRefusal(sale: Sale): Refusal | null {
  if (!shipsAsParcel(sale.deliveryMethod as DeliveryMethod)) {
    return refuse(409, 'This piece doesn’t travel as a parcel: nothing to pack here.')
  }
  if (sale.status !== 'paid' && sale.status !== 'packing') {
    return refuse(409, 'You pack it once the buyer has paid.')
  }
  if (sale.packedAt) return refuse(409, PACKED)
  return null
}

// ── The answer ────────────────────────────────────────────────────────────

export async function answerInStudio(
  signer: Signer,
  saleId: string,
  input: { answer: unknown; pickupDate?: unknown },
  now = new Date(),
): Promise<SaleResult> {
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  if (!sale.artistAskedAt) return refuse(409, 'This sale isn’t waiting for your answer.')
  const answered = await answerSale(saleId, sale.artistAskedAt, input, signer, now)
  return answered.ok ? { ok: true } : refuse(answered.status, answered.error)
}

// ── The pickup day ────────────────────────────────────────────────────────

/** From tomorrow on, until it's ready for pickup. */
export async function setPickupDay(
  signer: Signer,
  saleId: string,
  value: unknown,
  now = new Date(),
): Promise<SaleResult> {
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  if (!['awaiting_payment', 'paid', 'packing'].includes(sale.status)) {
    return refuse(409, 'The pickup day can’t change any more. Write to us if it has to.')
  }
  const day = parseDay(value)
  if (!day || day <= madridDate(now)) {
    return refuse(400, 'Choose the day it will be packed and ready for pickup, from tomorrow on.')
  }
  const pickupDate = new Date(`${day}T00:00:00Z`)
  if (sale.pickupDate?.getTime() === pickupDate.getTime()) return { ok: true }
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id: saleId, updatedAt: sale.updatedAt },
    data: { pickupDate },
  })
  if (count === 0) return refuse(409, CHANGED)
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId,
      ...saleEvent(signer, 'details', `Ready for pickup on ${dayText(pickupDate)}.`),
    },
  })
  return { ok: true }
}

// ── Packing ───────────────────────────────────────────────────────────────

export async function tickPacking(
  saleId: string,
  item: unknown,
  checked: unknown,
): Promise<SaleResult> {
  // Ticks come quickly one after another: one that lands while another is saved reads again.
  for (let attempt = 0; attempt < 3; attempt++) {
    const sale = await readSale(saleId)
    if (!sale) return refuse(404, NOT_FOUND)
    const refused = packingRefusal(sale)
    if (refused) return refused
    if (!checklistOf(sale).some(({ id }) => id === item) || typeof checked !== 'boolean') {
      return refuse(400, 'That isn’t on the list.')
    }
    const id = item as string
    const after = checked
      ? [...new Set([...sale.packingChecked, id])]
      : sale.packingChecked.filter((one) => one !== id)
    const { count } = await prisma.uniqueSale.updateMany({
      where: { id: saleId, packedAt: null, updatedAt: sale.updatedAt },
      data: { packingChecked: after },
    })
    if (count > 0) return { ok: true }
  }
  return refuse(409, CHANGED)
}

/** Saved again as a JPEG: nothing a camera wrote, where it was taken above all, stays. */
const cleanPhoto = (bytes: Buffer) =>
  sharp(bytes)
    .autoOrient()
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer()

export async function addSalePackingPhoto(
  saleId: string,
  step: unknown,
  bytes: Buffer,
  now = new Date(),
): Promise<SaleResult> {
  if (!isPackingPhotoStep(step)) return refuse(400, 'Choose which photos these are.')
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  const refused = packingRefusal(sale)
  if (refused) return refused
  const before = packingPhotosOf(sale.packingPhotos)
  const { max, label } = PACKING_PHOTO_STEPS.find(({ id }) => id === step)!
  if (before.filter((photo) => photo.step === step).length >= max) {
    return refuse(400, `Up to ${max} photos of ${label.toLowerCase()}. Remove one to add another.`)
  }
  const photo = await cleanPhoto(bytes).catch(() => null)
  if (!photo) return refuse(400, 'That photo couldn’t be read. Use a JPG, PNG or WebP.')

  const key = buildUniqueSaleKey(saleId, 'jpg')
  try {
    await uploadPrivateToR2(key, photo, 'image/jpeg')
  } catch (error) {
    captureError(error, { flow: 'upload', stage: 'sale-packing-photo', extra: { saleId } })
    return refuse(502, 'The photo couldn’t be stored. Please try again.')
  }
  const after: StoredPackingPhoto[] = [...before, { step, key, uploadedAt: now.toISOString() }]
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id: saleId, packedAt: null, updatedAt: sale.updatedAt },
    data: { packingPhotos: after },
  })
  if (count === 0) {
    await dropFiles([key])
    return refuse(409, CHANGED)
  }
  return { ok: true }
}

export async function removeSalePackingPhoto(saleId: string, photoId: string): Promise<SaleResult> {
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  const refused = packingRefusal(sale)
  if (refused) return refused
  const before = packingPhotosOf(sale.packingPhotos)
  const after = before.filter(({ key }) => photoIdOf(key) !== photoId)
  if (after.length === before.length) return refuse(404, 'That photo isn’t there any more.')
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id: saleId, packedAt: null, updatedAt: sale.updatedAt },
    data: { packingPhotos: after },
  })
  if (count === 0) return refuse(409, CHANGED)
  await dropFiles(before.filter((photo) => !after.includes(photo)).map(({ key }) => key))
  return { ok: true }
}

/** Its bytes, always a JPEG; null when the sale has no such photo. */
export async function readSalePackingPhoto(
  saleId: string,
  photoId: string,
): Promise<Buffer | null> {
  const sale = await prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: { packingPhotos: true },
  })
  const photo = packingPhotosOf(sale?.packingPhotos).find(({ key }) => photoIdOf(key) === photoId)
  return photo ? getR2ObjectBuffer(photo.key) : null
}

/** "It's packed": every item ticked and the photos of both steps in. Paid moves on to Packing. */
export async function markPacked(
  signer: Signer,
  saleId: string,
  now = new Date(),
): Promise<SaleResult> {
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  const refused = packingRefusal(sale)
  if (refused) return refused
  const missing = packingMissing({
    items: checklistOf(sale),
    checked: sale.packingChecked,
    photos: packingPhotosOf(sale.packingPhotos),
  })
  if (missing.length > 0) return refuse(409, `Still to do: ${missing.join('; ')}.`)
  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.uniqueSale.updateMany({
      where: { id: saleId, packedAt: null, updatedAt: sale.updatedAt },
      data: {
        packedAt: now,
        ...(sale.status === 'paid' && { status: 'packing' }),
      },
    })
    if (count === 0) return false
    await tx.uniqueSaleEvent.create({
      data: {
        saleId,
        ...saleEvent(
          signer,
          'status',
          'Marked as packed, with the checklist ticked and the photos of the work and the parcel.',
          sale.status === 'paid' ? { from: 'paid', to: 'packing' } : {},
        ),
      },
    })
    return true
  })
  return done ? { ok: true } : refuse(409, CHANGED)
}

// ── Their invoice ─────────────────────────────────────────────────────────

/** Once it has left: for what they receive, a PDF. */
export async function uploadArtistInvoice(
  signer: Signer,
  saleId: string,
  file: { name: string; bytes: Buffer },
): Promise<SaleResult> {
  const sale = await readSale(saleId)
  if (!sale) return refuse(404, NOT_FOUND)
  if (sale.status !== 'shipped' && sale.status !== 'delivered') {
    return refuse(409, 'You send your invoice once it’s on its way.')
  }
  return storeSaleDocument(signer, saleId, 'artist_invoice', file)
}
