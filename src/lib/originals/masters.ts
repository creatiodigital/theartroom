import { withoutPosition } from '@/lib/artwork/withoutPosition'
import { MAX_ARTWORK_UPLOAD_SIZE } from '@/lib/imageConfig'
import { isValidImageType, processImage } from '@/lib/imageProcessor'
import prisma from '@/lib/prisma'
import {
  buildArtworkImageKey,
  buildPrivateOriginalKey,
  deleteFromR2,
  deletePrivateR2Key,
  getPresignedPrivateUploadUrl,
  getPrivateR2ObjectSize,
  getR2ObjectBuffer,
  uploadPrivateToR2,
  uploadToR2,
} from '@/lib/r2'

/**
 * An artwork's master (docs/gallerists G5, decision 7): ONE upload, as before. The file goes
 * straight to the PRIVATE bucket (presigned PUT); the server reads it there, makes the web image
 * visitors see (public bucket) and takes the print sizes from its pixels. The master itself is never
 * served: only the admin's download signs a 5-minute link to it. Masters from before G5 keep their
 * `originalImageUrl` on the public bucket until they're moved.
 *
 * Shared by the signed-in upload (`/api/upload/image`) and the artist's upload link
 * (`/api/original-upload/[token]`). Server only.
 */

// Restricted to formats both print providers accept (theprintspace: JPEG, PNG, TIFF).
export const MASTER_TYPES = ['image/jpeg', 'image/png', 'image/tiff'] as const

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/tiff': 'tif',
}

const EXT_TO_MIME = Object.fromEntries(
  Object.entries(MIME_TO_EXT).map(([mime, ext]) => [ext, mime]),
)

const TOO_LARGE = `File too large. Maximum is ${MAX_ARTWORK_UPLOAD_SIZE / (1024 * 1024)}MB.`
const WRONG_TYPE = 'Invalid file type. Please upload a JPG, PNG, or TIFF image.'

// `<env>/originals/<artworkId>/<uuid>.<ext>`: the key must name this artwork, so one upload's key
// can't be reused for another, and its extension one of the three.
const KEY_RE = /^(production|staging)\/originals\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\.(jpg|png|tif)$/

export const isSafeMasterKey = (key: unknown, artworkId: string): key is string =>
  typeof key === 'string' &&
  key.length <= 200 &&
  KEY_RE.test(key) &&
  key.includes(`/originals/${artworkId}/`)

/** The file name as stored and shown on the card: the base name, plain characters, at most 120. */
export function masterFileName(name: unknown, fallbackExt = 'jpg'): string {
  const base = typeof name === 'string' ? (name.split(/[\\/]/).pop() ?? '') : ''
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim()
  if (!clean) return `original.${fallbackExt}`
  return clean.length > 120 ? clean.slice(clean.length - 120) : clean
}

type Refusal = { ok: false; status: number; error: string }

/** Step 1: the declared type and size; a presigned PUT into the private bucket. */
export async function startMasterUpload(
  artworkId: string,
  contentType: unknown,
  fileSize: unknown,
): Promise<{ ok: true; presignedUrl: string; originalKey: string } | Refusal> {
  if (
    typeof contentType !== 'string' ||
    !(MASTER_TYPES as readonly string[]).includes(contentType)
  ) {
    return { ok: false, status: 400, error: 'Invalid file type. Accepted: JPG, PNG, TIFF.' }
  }
  if (typeof fileSize === 'number' && fileSize > MAX_ARTWORK_UPLOAD_SIZE) {
    return { ok: false, status: 400, error: TOO_LARGE }
  }
  const originalKey = buildPrivateOriginalKey(artworkId, MIME_TO_EXT[contentType])
  const presignedUrl = await getPresignedPrivateUploadUrl(originalKey, contentType)
  return { ok: true, presignedUrl, originalKey }
}

/** What an upload leaves on the artwork, as the editor shows it. */
export type MasterFacts = {
  imageUrl: string
  originalWidth: number
  originalHeight: number
  originalDpi: number | null
  originalFormat: string | null
  originalSizeBytes: number
  originalFileName: string
  originalUploadedAt: string
  originalUploadedByName: string
}

/**
 * Step 2: read what arrived in the private bucket, make the web image, point the artwork at both,
 * then retire the files they replace. `log` gets each step's timing (a function killed by a
 * timeout never reaches its catch, so the log is the only evidence of where it died).
 */
export async function storeMaster({
  artworkId,
  key,
  fileName,
  uploadedByName,
  log = () => {},
}: {
  artworkId: string
  key: string
  fileName: unknown
  uploadedByName: string
  log?: (step: string) => void
}): Promise<{ ok: true; facts: MasterFacts } | Refusal> {
  const artwork = await prisma.artwork.findUnique({
    where: { id: artworkId },
    select: { userId: true, imageUrl: true, originalImageUrl: true, originalKey: true },
  })
  if (!artwork) return { ok: false, status: 404, error: 'Artwork not found' }

  // A rejected upload must not stay in storage, but never delete the live master: the key comes
  // from the client and could name it.
  const discard = () =>
    key === artwork.originalKey ? Promise.resolve() : deletePrivateR2Key(key).catch(() => {})

  // The presigned PUT has no size ceiling and the declared size is the client's word: check the
  // real size BEFORE pulling the body into memory.
  const size = await getPrivateR2ObjectSize(key)
  log('headObject')
  if (size === null) {
    return { ok: false, status: 400, error: 'The file did not arrive. Please try again.' }
  }
  if (size > MAX_ARTWORK_UPLOAD_SIZE) {
    await discard()
    return { ok: false, status: 400, error: TOO_LARGE }
  }

  const buffer = await getR2ObjectBuffer(key)
  log(`downloadOriginal(${(buffer.length / 1024 / 1024).toFixed(1)}MB)`)
  if (buffer.length > MAX_ARTWORK_UPLOAD_SIZE) {
    await discard()
    return { ok: false, status: 400, error: TOO_LARGE }
  }
  if (!isValidImageType(buffer)) {
    await discard()
    return { ok: false, status: 400, error: WRONG_TYPE }
  }

  // Where it was taken comes out (docs/unique-sales, "Photos and videos lose their location"), and
  // only that, inside the file: it's never saved again, so the print lab gets the same picture,
  // color profile, resolution and size. A place that can't come out this way leaves the file as it
  // came (private: the admin and the print lab only) and says so in the log.
  let clean: Buffer | null = null
  try {
    clean = withoutPosition(buffer)
  } catch (error) {
    console.warn(`The master ${key} may say where it was taken; kept as it came:`, error)
  }
  if (clean) {
    await uploadPrivateToR2(key, clean, EXT_TO_MIME[key.split('.').pop() ?? ''] ?? 'image/jpeg')
    log('withoutPosition')
  }

  // No orientation transform: TPS prints the file's raw pixels ignoring any EXIF orientation, so
  // the pixel layout is the truth everywhere.
  const sharp = (await import('sharp')).default
  const metadata = await sharp(buffer).metadata()
  const formatMap: Record<string, string> = { jpeg: 'JPEG', png: 'PNG', tiff: 'TIFF' }
  const originalWidth = metadata.width ?? 0
  const originalHeight = metadata.height ?? 0
  const originalDpi = metadata.density ?? null
  const originalFormat = formatMap[metadata.format ?? ''] ?? metadata.format?.toUpperCase() ?? null
  log(
    `metadata(${originalWidth}x${originalHeight}, ${((originalWidth * originalHeight) / 1e6).toFixed(1)}MP)`,
  )

  const processed = await processImage(buffer)
  log(`processImage(-> ${(processed.length / 1024).toFixed(0)}KB)`)

  // The replacement FIRST; the old files only once the row points at the new ones. The worst case
  // is then a harmless orphan, never an artwork whose only image is gone (2026-08-25).
  const webUrl = await uploadToR2(
    await buildArtworkImageKey(artwork.userId, artworkId),
    processed,
    'image/webp',
  )
  log('uploadWebp')

  const ext = key.split('.').pop() ?? 'jpg'
  const name = masterFileName(fileName, ext)
  const uploadedAt = new Date()
  await prisma.artwork.update({
    where: { id: artworkId },
    data: {
      imageUrl: webUrl,
      originalKey: key,
      // A master from before G5 lived on the public bucket; this one replaces it.
      originalImageUrl: null,
      originalWidth,
      originalHeight,
      originalDpi,
      originalFormat,
      originalSizeBytes: buffer.length,
      originalFileName: name,
      originalUploadedAt: uploadedAt,
      originalUploadedByName: uploadedByName,
    },
  })

  // Failures here are logged and swallowed: the replacement already succeeded.
  const retire = async (what: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      console.warn(`Failed to delete the old ${what}:`, error)
    }
  }
  if (artwork.imageUrl && artwork.imageUrl !== webUrl) {
    await retire('web image', () => deleteFromR2(artwork.imageUrl!))
  }
  if (artwork.originalKey && artwork.originalKey !== key) {
    await retire('master', () => deletePrivateR2Key(artwork.originalKey!))
  }
  if (artwork.originalImageUrl) {
    await retire('public master', () => deleteFromR2(artwork.originalImageUrl!))
  }
  log('deleteOldImages')

  return {
    ok: true,
    facts: {
      imageUrl: webUrl,
      originalWidth,
      originalHeight,
      originalDpi,
      originalFormat,
      originalSizeBytes: buffer.length,
      originalFileName: name,
      originalUploadedAt: uploadedAt.toISOString(),
      originalUploadedByName: uploadedByName,
    },
  }
}

/** The real person's full name, for "uploaded by Lucía Ferrer". */
export async function fullNameOf(userId: string, fallback: string): Promise<string> {
  const person = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, lastName: true },
  })
  return person ? `${person.name} ${person.lastName}`.trim() : fallback
}
