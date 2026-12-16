import { createHash } from 'node:crypto'
import sharp from 'sharp'

import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import {
  buildPackingKey,
  getPresignedPrivateDownloadUrl,
  getR2ObjectBuffer,
  uploadPrivateToR2,
} from '@/lib/r2'
import { sanitizeLine } from '@/utils/sanitizeLine'

import { PACKING_FILE_MAX_BYTES, PACKING_LOCKED, PACKING_PHOTOS_MAX } from './packing'
import { dropFiles, fileTypeOf } from './saleFiles'

/**
 * How a piece is packed, on the server (docs/unique-sales UQ8): its artist's photos and the insurer's
 * approval, both in the private bucket, by key and never by URL. The caller has asked who it is:
 * whoever may edit the artwork for the photos, the super admin for the approval.
 */

type Refused = { ok: false; status: 400 | 404 | 409 | 502; error: string }
export type PackingResult = { ok: true; photos: string[] } | Refused
const refuse = (status: Refused['status'], error: string): Refused => ({ ok: false, status, error })

const NOT_FOUND = 'This piece isn’t there any more.'
const NOT_STORED = 'The file couldn’t be stored. Please try again.'
const CHANGED = 'Its packing changed in another tab. Reload the page and try again.'

/** A photo outside the server is the last part of its key: opaque, and no address of a file. */
export const photoIdOf = (key: string) => key.slice(key.lastIndexOf('/') + 1).replace(/\.\w+$/, '')

const STORED = {
  title: true,
  name: true,
  packingType: true,
  packingPlan: true,
  packingPhotoKeys: true,
  packingApprovalKey: true,
  packingApprovalFileName: true,
  packingApprovedAt: true,
} as const
const readPacking = (id: string) => prisma.artwork.findUnique({ where: { id }, select: STORED })

/** What the insurer is asked about, as a fingerprint: an approval names it, so nothing unread passes. */
export const packingFingerprint = (piece: {
  packingType: string | null
  packingPlan: string | null
  packingPhotoKeys: string[]
}) =>
  createHash('sha256')
    .update(JSON.stringify([piece.packingType, piece.packingPlan, piece.packingPhotoKeys]))
    .digest('hex')

// ── The artist's photos ───────────────────────────────────────────────────

/** Saved again as a JPEG of a sensible size: nothing a camera wrote, its location above all, stays. */
const cleanPhoto = (bytes: Buffer) =>
  sharp(bytes)
    .autoOrient()
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer()

export async function addPackingPhoto(id: string, bytes: Buffer): Promise<PackingResult> {
  const piece = await readPacking(id)
  if (!piece) return refuse(404, NOT_FOUND)
  if (piece.packingApprovedAt) return refuse(409, PACKING_LOCKED)
  const { packingPhotoKeys: before } = piece
  if (before.length >= PACKING_PHOTOS_MAX) {
    return refuse(
      400,
      `Up to ${PACKING_PHOTOS_MAX} photos of the packing. Remove one to add another.`,
    )
  }
  const photo = await cleanPhoto(bytes).catch(() => null)
  if (!photo) return refuse(400, 'That photo couldn’t be read. Use a JPG, PNG or WebP.')

  const key = buildPackingKey(id, 'jpg')
  try {
    await uploadPrivateToR2(key, photo, 'image/jpeg')
  } catch (error) {
    captureError(error, { flow: 'upload', stage: 'packing-photo', extra: { artworkId: id } })
    return refuse(502, NOT_STORED)
  }
  const after = [...before, key]
  if (!(await setPhotos(id, before, after))) {
    await dropFiles([key])
    return refuse(409, CHANGED)
  }
  return { ok: true, photos: after.map(photoIdOf) }
}

export async function removePackingPhoto(id: string, photoId: string): Promise<PackingResult> {
  const piece = await readPacking(id)
  if (!piece) return refuse(404, NOT_FOUND)
  if (piece.packingApprovedAt) return refuse(409, PACKING_LOCKED)
  const { packingPhotoKeys: before } = piece
  const after = before.filter((key) => photoIdOf(key) !== photoId)
  if (after.length === before.length) return refuse(404, 'That photo isn’t there any more.')
  if (!(await setPhotos(id, before, after))) return refuse(409, CHANGED)
  await dropFiles(before.filter((key) => !after.includes(key)))
  return { ok: true, photos: after.map(photoIdOf) }
}

/** Only from what was read, and never once approved. */
async function setPhotos(id: string, before: string[], after: string[]): Promise<boolean> {
  const { count } = await prisma.artwork.updateMany({
    where: { id, packingApprovedAt: null, packingPhotoKeys: { equals: before } },
    data: { packingPhotoKeys: after },
  })
  return count > 0
}

/** Its bytes, always a JPEG; null when there is no such photo on this piece. */
export async function readPackingPhoto(id: string, photoId: string): Promise<Buffer | null> {
  const piece = await readPacking(id)
  const key = piece?.packingPhotoKeys.find((one) => photoIdOf(one) === photoId)
  return key ? getR2ObjectBuffer(key) : null
}

// ── The insurer's approval ────────────────────────────────────────────────

/** After `canApproveOriginals`. The packing stays as it is from here on. */
export async function approvePacking(
  actor: Actor,
  id: string,
  { seen, file }: { seen: string; file: { name: string; bytes: Buffer } },
): Promise<{ ok: true } | Refused> {
  const piece = await readPacking(id)
  if (!piece) return refuse(404, NOT_FOUND)
  if (piece.packingApprovedAt) {
    return refuse(409, 'It already has an approval. Remove it to add another.')
  }
  if (!piece.packingPlan || piece.packingPhotoKeys.length === 0) {
    return refuse(409, 'Its packing isn’t described and photographed yet.')
  }
  if (seen !== packingFingerprint(piece)) {
    return refuse(
      409,
      'Its packing changed since you opened this page. Reload it and read it again.',
    )
  }
  if (file.bytes.length > PACKING_FILE_MAX_BYTES) return refuse(400, 'Keep the file under 4 MB.')
  const type = fileTypeOf(file.bytes)
  if (!type) return refuse(400, 'Upload a PDF, a JPG or a PNG.')

  const key = buildPackingKey(id, type.ext)
  try {
    await uploadPrivateToR2(key, file.bytes, type.mime)
  } catch (error) {
    captureError(error, { flow: 'upload', stage: 'packing-approval', extra: { artworkId: id } })
    return refuse(502, NOT_STORED)
  }
  const { count } = await prisma.artwork.updateMany({
    where: {
      id,
      packingApprovedAt: null,
      packingType: piece.packingType,
      packingPlan: piece.packingPlan,
      packingPhotoKeys: { equals: piece.packingPhotoKeys },
    },
    data: {
      packingApprovalKey: key,
      packingApprovalFileName: sanitizeLine(file.name).slice(0, 120) || `approval.${type.ext}`,
      packingApprovedAt: new Date(),
      // An editor opened before this can't save over it (docs/gallerists G3).
      editVersion: { increment: 1 },
    },
  })
  if (count === 0) {
    await dropFiles([key])
    return refuse(409, CHANGED)
  }
  await recordAudit(actor, {
    action: 'original.packing-approve',
    record: { type: 'artwork', id, label: piece.title || piece.name },
  })
  return { ok: true }
}

/** After `canApproveOriginals`: the packing has to change. Not once a sale was made on it. */
export async function removePackingApproval(
  actor: Actor,
  id: string,
): Promise<{ ok: true } | Refused> {
  const piece = await readPacking(id)
  if (!piece) return refuse(404, NOT_FOUND)
  if (!piece.packingApprovedAt) return refuse(409, 'It has no approval to remove.')
  const { count } = await prisma.artwork.updateMany({
    where: {
      id,
      packingApprovalKey: piece.packingApprovalKey,
      uniqueSales: { none: { status: { not: 'released' } } },
    },
    data: {
      packingApprovalKey: null,
      packingApprovalFileName: null,
      packingApprovedAt: null,
      editVersion: { increment: 1 },
    },
  })
  if (count === 0) return refuse(409, 'This piece has a sale that relies on this approval.')
  if (piece.packingApprovalKey) await dropFiles([piece.packingApprovalKey])
  await recordAudit(actor, {
    action: 'original.packing-remove',
    record: { type: 'artwork', id, label: piece.title || piece.name },
  })
  return { ok: true }
}

/** A link that lasts five minutes; null without an approval. */
export async function packingApprovalUrl(id: string): Promise<string | null> {
  const piece = await readPacking(id)
  return piece?.packingApprovalKey
    ? getPresignedPrivateDownloadUrl(
        piece.packingApprovalKey,
        piece.packingApprovalFileName ?? 'approval',
      )
    : null
}
