import prisma from '@/lib/prisma'
import {
  buildUniqueSaleKey,
  copyPublicToPrivate,
  deletePrivateR2Key,
  extractR2KeyFromUrl,
} from '@/lib/r2'

import type { DocumentKind } from './saleView'

/**
 * The files an original's sale keeps of its own (docs/unique-sales UQ9): its condition photos, copied
 * into the private bucket when it starts, so a later edit of the artwork can't change what the insurer
 * is shown. Keys, never URLs. Server only.
 */

export type StoredPhoto = { key: string; label: string | null }

export type StoredDocument = {
  id: string
  kind: DocumentKind
  key: string
  name: string
  uploadedAt: string
}
export const documentsOf = (stored: unknown): StoredDocument[] =>
  Array.isArray(stored) ? (stored as StoredDocument[]) : []

/** What the file is, by its first bytes, whatever its name says. */
export function fileTypeOf(bytes: Buffer): { ext: string; mime: string } | null {
  const starts = (...hex: number[]) => hex.every((byte, i) => bytes[i] === byte)
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    return { ext: 'pdf', mime: 'application/pdf' }
  }
  if (starts(0xff, 0xd8, 0xff)) return { ext: 'jpg', mime: 'image/jpeg' }
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { ext: 'png', mime: 'image/png' }
  return null
}

/** The piece's labeled photos (front, back, corners…): the ones its condition was approved on. */
export async function copyConditionPhotos(
  artworkId: string,
  saleId: string,
): Promise<StoredPhoto[]> {
  const media = await prisma.artworkMedia.findMany({
    where: { artworkId, kind: 'image', role: { not: null } },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: { url: true, role: true },
  })
  const copied: StoredPhoto[] = []
  try {
    for (const { url, role } of media) {
      const source = extractR2KeyFromUrl(url)
      if (!source) throw new Error('A condition photo has no file to copy.')
      const ext = source.split('.').pop()?.toLowerCase() ?? ''
      const key = buildUniqueSaleKey(saleId, /^[a-z0-9]{2,4}$/.test(ext) ? ext : 'jpg')
      await copyPublicToPrivate(source, key)
      copied.push({ key, label: role })
    }
    return copied
  } catch (error) {
    await dropFiles(copied.map(({ key }) => key))
    throw error
  }
}

/** Best effort: a file left behind is private, and the sale doesn't point to it. */
export async function dropFiles(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => deletePrivateR2Key(key).catch(() => undefined)))
}
