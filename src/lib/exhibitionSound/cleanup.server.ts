import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { deleteFromR2, exhibitionSoundFolder, extractR2KeyFromUrl } from '@/lib/r2'

import { roomSoundOf } from '.'

/** The sound a published snapshot holds (what visitors hear), or null. */
export const publishedSoundUrl = (snapshot: unknown): string | null =>
  roomSoundOf(
    (snapshot as { exhibition?: { exhibitionSound?: unknown } } | null)?.exhibition
      ?.exhibitionSound,
  )?.url ?? null

/**
 * Deletes a sound file the exhibition no longer uses (docs/background-sound BS1). Judged from the
 * row as it is now: a file the draft or the published room still points at stays, so a sound
 * replaced in the editor keeps playing to visitors until the next publish, which then clears it.
 * A gone exhibition uses none. Only ever this exhibition's own folder, in this environment.
 * A failed cleanup never fails the save it follows.
 */
export async function deleteUnusedSound(exhibitionId: string, url: string | null | undefined) {
  if (!url) return
  try {
    const key = extractR2KeyFromUrl(url)
    if (!key?.startsWith(exhibitionSoundFolder(exhibitionId))) return
    const now = await prisma.exhibition.findUnique({
      where: { id: exhibitionId },
      select: { exhibitionSound: true, publishedSnapshot: true },
    })
    if (roomSoundOf(now?.exhibitionSound)?.url === url) return
    if (publishedSoundUrl(now?.publishedSnapshot) === url) return
    await deleteFromR2(url)
  } catch (error) {
    console.error('[exhibition sound] old file not removed:', error)
    captureError(error, {
      flow: 'upload',
      stage: 'exhibition-sound-cleanup',
      level: 'warning',
      extra: { exhibitionId },
    })
  }
}
