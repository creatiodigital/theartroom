import { randomUUID, randomBytes } from 'crypto'

import {
  S3Client,
  CopyObjectCommand,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import prisma from '@/lib/prisma'

// ── R2 client ────────────────────────────────────────────────────────────────

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
  // Bound the wait when the endpoint stops answering. The SDK's default is to
  // wait indefinitely for a socket, so packets that are dropped rather than
  // refused (a Spanish ISP blackholing Cloudflare ranges during a LaLiga
  // window is the case we actually hit) leave every caller hanging for
  // minutes instead of raising. Callers already treat an R2 failure as a
  // handled error — the invoice send path logs the upload failure and carries
  // on, since the row is committed and the email attaches the buffer directly
  // — but that recovery only runs if the SDK ever gives up.
  //
  // Deliberately NOT requestTimeout: that one caps total wall-clock per
  // request, which scales with payload, and would break the 60 MB+ original
  // masters on a slow uplink. Both settings below are size-independent:
  //   connectionTimeout — socket never established (blackhole, DNS black hole)
  //   socketTimeout     — socket idle this long; resets on every byte, so a
  //                       slow-but-progressing upload is never cut off
  // With the default 3 attempts, an unreachable endpoint now surfaces in
  // ~15s rather than ~225s.
  requestHandler: {
    connectionTimeout: 5_000,
    socketTimeout: 20_000,
  },
})

const BUCKET = process.env.R2_BUCKET_NAME!
const PUBLIC_URL = process.env.R2_PUBLIC_URL!

// Dedicated bucket for invoice PDFs — must have NO public domain attached.
// Falls back to the main (public) bucket when unset so local dev keeps
// working, but production MUST set R2_PRIVATE_BUCKET_NAME before invoicing
// goes live: on the main bucket the only protection is key secrecy.
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET_NAME || BUCKET

// ── Environment prefix ───────────────────────────────────────────────────────

/** Every environment's prefix in the main bucket: each stores its files under its own. */
export const R2_ENV_PREFIXES = ['production', 'staging'] as const
export type R2EnvPrefix = (typeof R2_ENV_PREFIXES)[number]

function getEnvPrefix(): R2EnvPrefix {
  return process.env.NEXT_PUBLIC_APP_ENV === 'production' ? 'production' : 'staging'
}

// ── Random suffix ────────────────────────────────────────────────────────────

function randomSuffix(): string {
  // CSPRNG, not Math.random(): on the main (public) bucket the object key IS
  // the only access control, so the unguessable suffix must not be derivable
  // from engine state. 12 hex chars ≈ 48 bits.
  return randomBytes(6).toString('hex')
}

// ── Resolve artist handler from userId ───────────────────────────────────────

async function getArtistHandler(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { handler: true },
  })
  // Fallback to userId if handler is not found (shouldn't happen)
  return user?.handler ?? userId
}

// ── Upload ───────────────────────────────────────────────────────────────────

/**
 * Upload a file to R2.
 * @param key - The full object key (e.g. "production/artist-slug/abc123.webp")
 * @param body - File contents as Buffer
 * @param contentType - MIME type
 * @returns Public URL of the uploaded file
 */
export async function uploadToR2(key: string, body: Buffer, contentType: string): Promise<string> {
  await r2.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  )
  return `${PUBLIC_URL}/${key}`
}

// ── Private invoice storage (AR-131) ──────────────────────────────────────────

/**
 * Build a private R2 key for an invoice PDF. The suffix is a cryptographically
 * random UUID (never Math.random — its state is recoverable from the public
 * asset keys minted by the same process). The key is stored on the Invoice row
 * and the PDF is only ever served through the admin-guarded download route.
 */
export function buildInvoiceKey(orderId: string, number: string): string {
  return `${getEnvPrefix()}/invoices/${orderId}/${number}-${randomUUID()}.pdf`
}

/**
 * Upload a private object to the private bucket. Returns nothing — the
 * caller stores the `key`, never a public URL. Used for invoice PDFs.
 */
export async function uploadPrivateToR2(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await r2.send(
    new PutObjectCommand({
      Bucket: PRIVATE_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'private, no-store',
    }),
  )
}

/** True when an object already exists at `key` in the private bucket. Used to
 *  make invoice PDF uploads write-once: an archived document is never
 *  overwritten by a re-send. */
export async function r2ObjectExists(key: string): Promise<boolean> {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }))
    return true
  } catch {
    return false
  }
}

/** Fetch a private object's bytes as a Buffer (server-side only). */
export async function getR2ObjectBuffer(key: string): Promise<Buffer> {
  const res = await r2.send(new GetObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }))
  if (!res.Body) throw new Error(`R2 object not found: ${key}`)
  const bytes = await res.Body.transformToByteArray()
  return Buffer.from(bytes)
}

/** Delete a private-bucket object by key. Dev reset tooling only — invoice
 *  PDFs are immutable in normal operation. */
export async function deletePrivateR2Key(key: string): Promise<void> {
  await r2.send(new DeleteObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }))
}

// ── Raw 3D scans and masters (docs/gallerists G4, G5): the private bucket, signed links only ──

/**
 * A raw scan's key in the private bucket: `<env>/raw-models/<artworkId>/<uuid>.glb`. The UUID
 * keeps each upload apart (a replaced scan is deleted after the new one is stored).
 */
export function buildRawModelKey(artworkId: string): string {
  return `${getEnvPrefix()}/raw-models/${artworkId}/${randomUUID()}.glb`
}

/**
 * An artwork's master (docs/gallerists G5) in the private bucket:
 * `<env>/originals/<artworkId>/<uuid>.<ext>`. Never served; the admin's download signs it.
 */
export function buildPrivateOriginalKey(artworkId: string, ext: string): string {
  return `${getEnvPrefix()}/originals/${artworkId}/${randomUUID()}.${ext}`
}

/**
 * A file of an original's sale (docs/unique-sales UQ9, UQ11) in the private bucket: a copy of a
 * condition photo, or a document. `<env>/unique-sales/<saleId>/<uuid>.<ext>`.
 */
export function buildUniqueSaleKey(saleId: string, ext: string): string {
  return `${getEnvPrefix()}/unique-sales/${saleId}/${randomUUID()}.${ext}`
}

/**
 * A file about how an original is packed (docs/unique-sales UQ8) in the private bucket: one of its
 * artist's photos, or the insurer's approval. `<env>/packing/<artworkId>/<uuid>.<ext>`.
 */
export function buildPackingKey(artworkId: string, ext: string): string {
  return `${getEnvPrefix()}/packing/${artworkId}/${randomUUID()}.${ext}`
}

/**
 * A presigned PUT into the PRIVATE bucket, for a file too large for a serverless body. The
 * bucket needs a CORS rule allowing PUT from the site's origins (the public bucket has one).
 */
export async function getPresignedPrivateUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 3600,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: PRIVATE_BUCKET,
    Key: key,
    ContentType: contentType,
  })
  return getSignedUrl(r2, command, { expiresIn })
}

/**
 * Copies a main-bucket object into the private bucket (docs/gallerists G5: moving a master from
 * before G5; scripts/move-originals-private.ts). Server-side, nothing passes through here.
 */
export async function copyPublicToPrivate(sourceKey: string, destKey: string): Promise<void> {
  await r2.send(
    new CopyObjectCommand({
      Bucket: PRIVATE_BUCKET,
      Key: destKey,
      CopySource: `${BUCKET}/${sourceKey.split('/').map(encodeURIComponent).join('/')}`,
    }),
  )
}

/** A private object's size in bytes, or null when it isn't there. */
export async function getPrivateR2ObjectSize(key: string): Promise<number | null> {
  try {
    const res = await r2.send(new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }))
    return typeof res.ContentLength === 'number' ? res.ContentLength : null
  } catch {
    return null
  }
}

/** Bytes `start` to `end` (inclusive) of a private object: a header, without the whole file. */
export async function getPrivateR2ObjectRange(
  key: string,
  start: number,
  end: number,
): Promise<Uint8Array> {
  const res = await r2.send(
    new GetObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key, Range: `bytes=${start}-${end}` }),
  )
  if (!res.Body) throw new Error('R2 object not found')
  return res.Body.transformToByteArray()
}

/**
 * A signed GET of a private object that downloads under `fileName`. Short-lived: the caller logs
 * the download before it hands the link out.
 */
export async function getPresignedPrivateDownloadUrl(
  key: string,
  fileName: string,
  expiresIn = 300,
  bucket: 'private' | 'public' = 'private',
): Promise<string> {
  const command = new GetObjectCommand({
    // 'public': a master from before G5, still on the main bucket until it's moved.
    Bucket: bucket === 'private' ? PRIVATE_BUCKET : BUCKET,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${fileName.replace(/["\\]/g, '')}"`,
  })
  return getSignedUrl(r2, command, { expiresIn })
}

// ── URL → key helpers ────────────────────────────────────────────────────────

/**
 * Extract the R2 object key from a public URL by stripping any of the
 * known host prefixes the app has used over time (custom domain,
 * r2.dev development URL, current production domain). Reused by
 * `deleteFromR2` and the reconciliation script.
 *
 * Returns `null` for URLs that can't possibly be R2 (e.g. legacy
 * Vercel Blob storage), so callers can skip them safely.
 */
export function extractR2KeyFromUrl(url: string): string | null {
  if (!url) return null
  if (url.includes('blob.vercel-storage.com')) return null
  const stripped = url
    .replace(`${PUBLIC_URL}/`, '')
    .replace(/^https?:\/\/pub-[a-f0-9]+\.r2\.dev\//, '')
    .replace(/^https?:\/\/assets\.theartroom\.gallery\//, '')
  // If nothing was stripped, the URL wasn't pointing at R2.
  if (stripped === url) return null
  return stripped
}

// ── Delete ───────────────────────────────────────────────────────────────────

/**
 * Delete a file from R2 by its public URL.
 * Handles multiple URL formats: custom domain, r2.dev, and legacy URLs.
 */
export async function deleteFromR2(url: string): Promise<void> {
  // Skip Vercel Blob URLs — they can't be deleted via R2
  if (url.includes('blob.vercel-storage.com')) {
    console.info('[R2] Skipping Vercel Blob URL (legacy):', url)
    return
  }
  // Only a URL on one of our R2 hosts names an object. Anything else (a bare
  // key, a foreign URL) is not ours to delete — every caller passes a URL the
  // server itself stored, so this is a guard, not a behavior change.
  const key = extractR2KeyFromUrl(url)
  if (!key) {
    console.warn('[R2] Refusing to delete a non-R2 URL:', url)
    return
  }
  await r2.send(
    new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: key,
    }),
  )
}

/**
 * Return the byte size of a main-bucket object by key, or null if it can't be
 * read. Used to verify a client-uploaded object's real size after a presigned
 * PUT (the presigned URL itself imposes no size limit, and the declared
 * fileSize is client-supplied and optional).
 */
export async function getR2ObjectSize(key: string): Promise<number | null> {
  try {
    const res = await r2.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))
    return typeof res.ContentLength === 'number' ? res.ContentLength : null
  } catch {
    return null
  }
}

/**
 * Delete a single R2 object by its key (no URL parsing). Used by
 * maintenance scripts that already have raw keys from a list call.
 */
export async function deleteR2KeyDirect(key: string): Promise<void> {
  await r2.send(
    new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: key,
    }),
  )
}

// ── List ─────────────────────────────────────────────────────────────────────

/**
 * List every object key in the R2 bucket, optionally filtered by
 * prefix. Pages through results so callers don't have to. Intended
 * for maintenance scripts (orphan reconciliation, audits) — too
 * expensive for request-path use on large buckets.
 */
export async function listAllR2Keys(prefix?: string): Promise<string[]> {
  const keys: string[] = []
  let continuationToken: string | undefined
  do {
    const res = await r2.send(
      new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key)
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (continuationToken)
  return keys
}

// ── Presigned URL (for client-side uploads) ──────────────────────────────────

/**
 * Generate a presigned PUT URL for direct client-to-R2 uploads.
 * Used for large files (videos) that exceed Vercel's serverless body limit.
 */
export async function getPresignedUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 3600,
  cacheControl?: string,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    // Signed into the URL when given: the uploader must send the same header.
    ...(cacheControl ? { CacheControl: cacheControl } : {}),
  })
  return getSignedUrl(r2, command, { expiresIn })
}

// ── Key builders ─────────────────────────────────────────────────────────────
// These build the R2 object key for each asset type.
// Structure: {env}/{artist-handler}/{artworkId}-{suffix}.{ext}

export async function buildArtworkImageKey(userId: string, artworkId: string): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/artists/${handler}/${artworkId}-${randomSuffix()}.webp`
}

export async function buildArtworkMediaKey(
  userId: string,
  artworkId: string,
  ext: string,
): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/artists/${handler}/${artworkId}-${randomSuffix()}.${ext}`
}

/**
 * An Object's 3D model (docs/objects O4): one cleaned .glb in a folder per artwork,
 * `<env>/artists/<handler>/<artworkId>/model/<suffix>.glb`. Uploaded by the gallery team only.
 */
export async function buildArtworkModelKey(userId: string, artworkId: string): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/artists/${handler}/${artworkId}/model/${randomSuffix()}.glb`
}

/** Fetch a main-bucket object's bytes (server-side only), e.g. an uploaded .glb to check it. */
export async function getPublicBucketObjectBuffer(key: string): Promise<Buffer> {
  const res = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const bytes = await res.Body?.transformToByteArray()
  if (!bytes) throw new Error(`Empty object: ${key}`)
  return Buffer.from(bytes)
}

// Aliases — kept for call-site clarity (video vs sound context)
export const buildArtworkVideoKey = buildArtworkMediaKey
export const buildArtworkSoundKey = buildArtworkMediaKey

/**
 * Supplementary media for an artwork page — close-ups, print mockups, an
 * optional short film.
 *
 * A FOLDER PER ARTWORK, unlike the older builders above which put the artwork
 * id in the filename and share one flat folder per artist. With up to 24 assets
 * per work that flat folder becomes unreadable, and three things get harder for
 * no reason: browsing one artwork's assets by hand, reconciling orphans by
 * prefix, and sweeping everything when an artwork is deleted. Its own
 * `supplementary/` segment also keeps it distinct from the artwork's own video
 * and sound: one is the work, the other is evidence about it.
 */
export async function buildArtworkSupplementaryKey(
  userId: string,
  artworkId: string,
  ext: string,
): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/artists/${handler}/${artworkId}/supplementary/${randomSuffix()}.${ext}`
}

export async function buildProfileImageKey(userId: string): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/profiles/${handler}/avatar-${randomSuffix()}.webp`
}

// Artist signature stored as a transparent PNG alongside the profile
// image. Supplied to theprintspace, which prints it on limited editions' certificates (never on a print).
export async function buildSignatureImageKey(userId: string): Promise<string> {
  const handler = await getArtistHandler(userId)
  return `${getEnvPrefix()}/profiles/${handler}/signature-${randomSuffix()}.png`
}

export async function buildExhibitionImageKey(exhibitionId: string): Promise<string> {
  // Look up exhibition URL slug for a readable path
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: { url: true },
  })
  const slug = exhibition?.url ?? exhibitionId
  return `${getEnvPrefix()}/exhibitions/${slug}/featured-${randomSuffix()}.webp`
}

/**
 * A stored light bake (AR-161). One folder per exhibition per bake id, so two
 * bakes never share a key and a new bake can never be served from a stale cache.
 */
export function buildExhibitionBakeKey(exhibitionId: string, bakeId: string, file: string): string {
  return `${getEnvPrefix()}/exhibitions/${exhibitionId}/bakes/${bakeId}/${file}`
}

/** Where an exhibition's sound files live (docs/background-sound), in this environment. */
export function exhibitionSoundFolder(exhibitionId: string): string {
  return `${getEnvPrefix()}/exhibitions/${exhibitionId}/sound/`
}

/** An exhibition's sound file: each upload its own, so a replaced one is never served from cache. */
export function buildExhibitionSoundKey(exhibitionId: string, ext: string): string {
  return `${exhibitionSoundFolder(exhibitionId)}${randomUUID()}.${ext}`
}

/**
 * A print presentation's stored render: one file per fingerprint and size (1800 or 900 px wide),
 * under this environment's prefix — or another's, to recognize the files it stored.
 */
export function buildPresentationKey(
  artworkId: string,
  fingerprint: string,
  widthPx: number,
  env: R2EnvPrefix = getEnvPrefix(),
): string {
  return buildPresentationFileKey(artworkId, `${fingerprint}-${widthPx}.webp`, env)
}

/** Any file of an artwork's print presentation (the framed render, its photos), by its name. */
export function buildPresentationFileKey(
  artworkId: string,
  fileName: string,
  env: R2EnvPrefix = getEnvPrefix(),
): string {
  return `${env}/presentations/${artworkId}/${fileName}`
}

/** The public URL of a main-bucket object key. */
export function publicUrlForKey(key: string): string {
  return `${PUBLIC_URL}/${key}`
}

export async function buildSlideImageKey(slideId: string): Promise<string> {
  return `${getEnvPrefix()}/slides/${slideId}/image-${randomSuffix()}.webp`
}

// Photo for a homepage announcement (AR-174).
export function buildAnnouncementImageKey(announcementId: string): string {
  return `${getEnvPrefix()}/announcements/${announcementId}/image-${randomSuffix()}.webp`
}

// A newsletter issue's own picture (docs/newsletter N5). Sent emails keep linking to it.
export function buildNewsletterImageKey(issueId: string): string {
  return `${getEnvPrefix()}/newsletter/${issueId}/image-${randomSuffix()}.webp`
}

// Banner image for a CMS PageContent row (currently only /prints).
export function buildPageBannerImageKey(slug: string): string {
  return `${getEnvPrefix()}/pages/${slug}/banner-${randomSuffix()}.webp`
}
