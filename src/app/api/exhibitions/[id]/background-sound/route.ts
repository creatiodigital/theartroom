import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { Prisma } from '@/generated/prisma'
import { requireOwnership } from '@/lib/authUtils'
import {
  EXHIBITION_SOUND_MAX_BYTES,
  SOUND_CREDIT_NEEDED,
  SOUND_RIGHTS_NEEDED,
  SOUND_WRONG_TYPE,
  exhibitionSoundOf,
  soundFileName,
  soundSettingsOf,
  soundTextTooLong,
  soundTooBig,
  type ExhibitionSound,
  type SoundRefusal,
} from '@/lib/exhibitionSound'
import { deleteUnusedSound } from '@/lib/exhibitionSound/cleanup.server'
import {
  SOUND_CONTENT_TYPE,
  readSoundFile,
  type SoundFormat,
} from '@/lib/exhibitionSound/soundFile'
import { getActor } from '@/lib/gallerists/actor'
import { EDIT_COALESCE_MINUTES, recordAudit } from '@/lib/gallerists/audit'
import { exhibitionWriteError } from '@/lib/gallerists/editLocks'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import {
  buildExhibitionSoundKey,
  deleteR2KeyDirect,
  exhibitionSoundFolder,
  getPresignedUploadUrl,
  getPublicBucketObjectBuffer,
  getR2ObjectSize,
  publicUrlForKey,
} from '@/lib/r2'

// Reading back and checking up to 40 MB takes a few seconds.
export const maxDuration = 60

/**
 * The exhibition's sound file (docs/background-sound BS1), for whoever may edit its room: the
 * artist, their gallerist as them, an admin as them.
 *
 *  - `POST { type: 'request-upload', format, fileSize, rights, credit }` → a presigned PUT for a key made
 *    here. The file goes straight to storage: it is larger than a request's body may be.
 *  - `POST { type: 'complete', key, fileName, rights, credit }` → the file is read back and checked (MP3
 *    or M4A by its bytes, at most 40 MB; a wrong one is deleted), and becomes the draft's sound.
 *    The settings of a sound it replaces are kept.
 *  - `DELETE` → the draft has no sound.
 *
 * Draft only: visitors hear it once the exhibition is published. Every file must come with the
 * rights confirmed ("I own this sound…"; who and when are kept) and a credit, which visitors are
 * shown (owner, 2026-12-11: no copyright issues). A file no longer used is deleted, except while
 * the published room still plays it (`deleteUnusedSound`).
 */

const refuse = (refusal: SoundRefusal, status: number) => NextResponse.json(refusal, { status })

const FORMATS: readonly string[] = Object.keys(SOUND_CONTENT_TYPE)
const isFormat = (value: unknown): value is SoundFormat =>
  typeof value === 'string' && FORMATS.includes(value)

/** A key this route made, for this exhibition, in this environment. */
const FILE_NAME = /^[0-9a-f-]{36}\.(mp3|m4a)$/
const isOwnKey = (key: unknown, exhibitionId: string): key is string => {
  const folder = exhibitionSoundFolder(exhibitionId)
  return (
    typeof key === 'string' && key.startsWith(folder) && FILE_NAME.test(key.slice(folder.length))
  )
}

/** The exhibition, once this person may edit its room; otherwise the answer that says why not. */
async function editable(id: string) {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      mainTitle: true,
      stage: true,
      published: true,
      previewEnabled: true,
      exhibitionSound: true,
    },
  })
  if (!exhibition) {
    return { refused: NextResponse.json({ error: 'Exhibition not found' }, { status: 404 }) }
  }
  const { error } = await requireOwnership(exhibition.userId)
  if (error) return { refused: error }
  // docs/gallerists: not while it is with the admin, nor while someone else edits it.
  const locked = await exhibitionWriteError(await getActor(), { id, stage: exhibition.stage })
  if (locked) return { refused: locked }
  return { exhibition }
}

type Editable = NonNullable<Awaited<ReturnType<typeof editable>>['exhibition']>

async function store(exhibition: Editable, sound: ExhibitionSound | null) {
  await prisma.exhibition.update({
    where: { id: exhibition.id },
    data: {
      exhibitionSound: sound ?? Prisma.DbNull,
      // As any edit of a room people already see: it waits for the next publish.
      ...((exhibition.published || exhibition.previewEnabled) && { hasPendingChanges: true }),
    },
  })
  await recordAudit(
    await getActor(),
    {
      action: 'exhibition.update',
      record: { type: 'exhibition', id: exhibition.id, label: exhibition.mainTitle },
      details: { fields: ['exhibitionSound'] },
    },
    { coalesceMinutes: EDIT_COALESCE_MINUTES },
  )
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const { exhibition, refused } = await editable(id)
    if (refused) return refused

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

    const current = exhibitionSoundOf(exhibition.exhibitionSound)
    if (body.rights !== true) return refuse(SOUND_RIGHTS_NEEDED, 400)
    const settings = soundSettingsOf({ ...current, credit: body.credit })
    if (!settings.credit) return refuse(SOUND_CREDIT_NEEDED, 400)
    if (soundTextTooLong(settings)) {
      return NextResponse.json({ error: 'The credit is too long.' }, { status: 400 })
    }

    if (body.type === 'request-upload') {
      if (!isFormat(body.format)) return refuse(SOUND_WRONG_TYPE, 400)
      if (typeof body.fileSize !== 'number' || !(body.fileSize > 0)) {
        return NextResponse.json({ error: 'The file is empty.' }, { status: 400 })
      }
      if (body.fileSize > EXHIBITION_SOUND_MAX_BYTES) return refuse(soundTooBig(body.fileSize), 400)
      const key = buildExhibitionSoundKey(id, body.format)
      const contentType = SOUND_CONTENT_TYPE[body.format]
      const presignedUrl = await getPresignedUploadUrl(key, contentType)
      return NextResponse.json({ presignedUrl, key, contentType })
    }

    if (body.type === 'complete') {
      const { key } = body
      if (!isOwnKey(key, id)) return NextResponse.json({ error: 'Invalid key' }, { status: 400 })
      const url = publicUrlForKey(key)
      // Never the file in use: a repeated request can't remove it.
      const discard = async () => {
        if (current?.url !== url) await deleteR2KeyDirect(key).catch(() => {})
      }

      const size = await getR2ObjectSize(key)
      if (size === null) {
        return NextResponse.json(
          { error: 'The file did not arrive.', help: 'Please try again.' },
          { status: 400 },
        )
      }
      if (size > EXHIBITION_SOUND_MAX_BYTES) {
        await discard()
        return refuse(soundTooBig(size), 400)
      }
      const file = readSoundFile(new Uint8Array(await getPublicBucketObjectBuffer(key)))
      // Stored as one type and really the other: a browser would be told the wrong one.
      if (!file || !key.endsWith(`.${file.format}`)) {
        await discard()
        return refuse(SOUND_WRONG_TYPE, 422)
      }

      const actor = await getActor()
      const sound: ExhibitionSound = {
        ...settings,
        url,
        fileName: soundFileName(body.fileName),
        bytes: size,
        durationSec: file.durationSec,
        rightsConfirmedBy: actor!.person.id,
        rightsConfirmedAt: new Date().toISOString(),
      }
      await store(exhibition, sound)
      if (current && current.url !== url) await deleteUnusedSound(id, current.url)
      return NextResponse.json({ sound })
    }

    return NextResponse.json({ error: 'Invalid request type' }, { status: 400 })
  } catch (error) {
    console.error('[POST /api/exhibitions/[id]/background-sound] error:', error)
    captureError(error, { flow: 'upload', stage: 'exhibition-sound', level: 'error' })
    return NextResponse.json(
      { error: 'The sound could not be saved.', help: 'Please try again.' },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const { exhibition, refused } = await editable(id)
    if (refused) return refused

    const current = exhibitionSoundOf(exhibition.exhibitionSound)
    if (current) {
      await store(exhibition, null)
      await deleteUnusedSound(id, current.url)
    }
    return NextResponse.json({ sound: null })
  } catch (error) {
    console.error('[DELETE /api/exhibitions/[id]/background-sound] error:', error)
    captureError(error, { flow: 'upload', stage: 'exhibition-sound-remove', level: 'error' })
    return NextResponse.json({ error: 'The sound could not be removed.' }, { status: 500 })
  }
}
