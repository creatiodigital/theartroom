import { createHash, randomBytes } from 'node:crypto'

import prisma from '@/lib/prisma'

/**
 * The artist's one-time upload link (docs/gallerists G5, originals-states §4–5): one file, one
 * use, 7 days; a new link cancels the previous one. The token is in the link alone: the database
 * keeps its SHA-256, so the link can't be read back from it (and "Copy link" works only while the
 * page that made it is open). Server only.
 */

export const UPLOAD_LINK_DAYS = 7
export const UPLOAD_LINK_MESSAGE_MAX = 1000

export const newUploadToken = () => randomBytes(32).toString('base64url')

export const hashUploadToken = (token: string) =>
  createHash('sha256').update(token).digest('hex')

/** The page an upload link opens, on the site the request came from. */
export const uploadLinkUrl = (origin: string, token: string) =>
  `${origin}/original-upload/${encodeURIComponent(token)}`

/** A token's shape: what `newUploadToken` makes (43 base64url characters). */
export const isUploadTokenShape = (token: unknown): token is string =>
  typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)

/** An artwork's open link, as its panel shows it ("Upload link sent to Lucía on 30 Nov"). */
export type UploadLinkSummary = {
  createdAt: string
  expiresAt: string
  sentTo: string | null
  createdByName: string
}

const openWhere = (now = new Date()) => ({
  usedAt: null,
  canceledAt: null,
  expiresAt: { gt: now },
})

export async function openUploadLink(artworkId: string): Promise<UploadLinkSummary | null> {
  const link = await prisma.originalUploadLink.findFirst({
    where: { artworkId, ...openWhere() },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true, expiresAt: true, sentTo: true, createdByName: true },
  })
  return link
    ? {
        createdAt: link.createdAt.toISOString(),
        expiresAt: link.expiresAt.toISOString(),
        sentTo: link.sentTo,
        createdByName: link.createdByName,
      }
    : null
}

/** Cancels every open link of the artwork (a new one replaces them; Cancel link). */
export const cancelUploadLinks = (artworkId: string) =>
  prisma.originalUploadLink.updateMany({
    where: { artworkId, usedAt: null, canceledAt: null },
    data: { canceledAt: new Date() },
  })

export type UploadLinkLookup = {
  id: string
  artworkId: string
  createdByName: string
  message: string | null
  createdAt: Date
  expiresAt: Date
  open: boolean
}

/** The link a token opens, open or not; null when there is none. */
export async function findUploadLink(token: string): Promise<UploadLinkLookup | null> {
  if (!isUploadTokenShape(token)) return null
  const link = await prisma.originalUploadLink.findUnique({
    where: { tokenHash: hashUploadToken(token) },
    select: {
      id: true,
      artworkId: true,
      createdByName: true,
      message: true,
      createdAt: true,
      expiresAt: true,
      usedAt: true,
      canceledAt: true,
    },
  })
  if (!link) return null
  const { usedAt, canceledAt, ...rest } = link
  return { ...rest, open: !usedAt && !canceledAt && link.expiresAt > new Date() }
}

/**
 * Takes the link for one upload: only one request ever wins it (the write is conditional).
 * `release` gives it back when storing the file then fails, so the artist can try again.
 */
export async function claimUploadLink(id: string) {
  const claimed = await prisma.originalUploadLink.updateMany({
    where: { id, ...openWhere() },
    data: { usedAt: new Date() },
  })
  return {
    ok: claimed.count === 1,
    release: () =>
      prisma.originalUploadLink.updateMany({ where: { id }, data: { usedAt: null } }),
  }
}
