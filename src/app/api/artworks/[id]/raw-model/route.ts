import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { editLockError } from '@/lib/gallerists/editLocks'
import { can } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import { GLB_HEADER_BYTES, glbTriangleCount, parseGlbJson, readGlbHeader } from '@/lib/objects/glb'
import { RAW_SCAN_MAX_BYTES, megabytes, rawScanFileName } from '@/lib/objects/rawScan'
import prisma from '@/lib/prisma'
import {
  buildRawModelKey,
  deletePrivateR2Key,
  getPresignedPrivateDownloadUrl,
  getPresignedPrivateUploadUrl,
  getPrivateR2ObjectRange,
  getPrivateR2ObjectSize,
} from '@/lib/r2'

export const maxDuration = 30

/**
 * An Object's raw 3D scan (docs/gallerists G4). The artist, or a gallerist viewing as one of her
 * artists, uploads it; it goes to the PRIVATE bucket and is never placed in the room or shown on a
 * page: the admin optimizes it and uploads the result through the model route (O4).
 *
 *  - `{ type: 'request-upload', fileName, fileSize }` → a presigned PUT for a key minted here.
 *  - `{ type: 'complete', key, fileName }` → the server reads the stored file's header (a binary
 *    glTF 2.0 whose declared length is its size) and its JSON for the triangle count, then stores
 *    the scan's facts. A new scan replaces the previous one (deleted after the new one is in).
 *  - `{ type: 'download' }` → the admin only: a signed 5-minute link, logged BEFORE it's issued
 *    ("logged like an original download"). No one else ever gets the file or its key.
 */
const KEY_RE = /^(production|staging)\/raw-models\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\.glb$/

const isSafeKey = (key: unknown, artworkId: string): key is string =>
  typeof key === 'string' &&
  key.length <= 200 &&
  KEY_RE.test(key) &&
  key.includes(`/raw-models/${artworkId}/`)

/** The JSON chunk is read for the triangle count; a bigger one is skipped (still a valid scan). */
const JSON_READ_MAX = 16 * 1024 * 1024

const NOT_GLB = 'This isn’t a binary glTF (.glb) file, so it was not stored.'
const TOO_LARGE = `The scan is too large: at most ${RAW_SCAN_MAX_BYTES / (1024 * 1024)} MB.`

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        title: true,
        artworkType: true,
        rawModelKey: true,
        rawModelFileName: true,
      },
    })
    if (!artwork) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })

    if (body.type === 'download') {
      if (!can(actor.role, 'production')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
      if (!artwork.rawModelKey) {
        return NextResponse.json({ error: 'There is no raw scan to download.' }, { status: 404 })
      }
      const fileName = artwork.rawModelFileName ?? 'raw-scan.glb'
      // Logged first: when the log can't be written, no link (strict).
      await recordAudit(
        actor,
        {
          action: 'object.raw-download',
          record: { type: 'artwork', id: artwork.id, label: artwork.title },
          details: { fileName },
        },
        { strict: true },
      )
      const url = await getPresignedPrivateDownloadUrl(artwork.rawModelKey, fileName)
      return NextResponse.json({ url })
    }

    if (!can(actor.role, 'object.raw-upload')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const { error: ownershipError } = await requireOwnership(artwork.userId)
    if (ownershipError) return ownershipError
    if (artwork.artworkType !== 'object') {
      return NextResponse.json({ error: 'Only an Object has a 3D scan.' }, { status: 400 })
    }
    const editing = await editLockError(actor, 'artwork', artwork.id)
    if (editing) return editing

    if (body.type === 'request-upload') {
      const fileName = rawScanFileName(body.fileName)
      if (!fileName) {
        return NextResponse.json({ error: 'Choose a .glb file.' }, { status: 400 })
      }
      if (typeof body.fileSize !== 'number' || body.fileSize <= 0) {
        return NextResponse.json({ error: 'The file is empty.' }, { status: 400 })
      }
      if (body.fileSize > RAW_SCAN_MAX_BYTES) {
        return NextResponse.json({ error: TOO_LARGE }, { status: 400 })
      }
      const key = buildRawModelKey(artwork.id)
      const presignedUrl = await getPresignedPrivateUploadUrl(key, 'model/gltf-binary')
      return NextResponse.json({ presignedUrl, key })
    }

    if (body.type === 'complete') {
      const { key } = body
      const fileName = rawScanFileName(body.fileName)
      if (!isSafeKey(key, artwork.id) || !fileName) {
        return NextResponse.json({ error: 'Invalid key' }, { status: 400 })
      }
      const discard = () => deletePrivateR2Key(key).catch(() => {})

      const size = await getPrivateR2ObjectSize(key)
      if (size === null) {
        return NextResponse.json(
          { error: 'The file did not arrive. Please try again.' },
          { status: 400 },
        )
      }
      if (size > RAW_SCAN_MAX_BYTES) {
        await discard()
        return NextResponse.json({ error: TOO_LARGE }, { status: 400 })
      }

      // The server's own reading of what was stored: never the browser's word.
      const header =
        size >= GLB_HEADER_BYTES
          ? readGlbHeader(await getPrivateR2ObjectRange(key, 0, GLB_HEADER_BYTES - 1))
          : null
      if (!header || header.length !== size || GLB_HEADER_BYTES + header.jsonLength > size) {
        await discard()
        return NextResponse.json({ error: NOT_GLB }, { status: 422 })
      }
      let triangles: number | null = null
      if (header.jsonLength <= JSON_READ_MAX) {
        const json = parseGlbJson(
          await getPrivateR2ObjectRange(key, GLB_HEADER_BYTES, GLB_HEADER_BYTES + header.jsonLength - 1),
        )
        if (!json) {
          await discard()
          return NextResponse.json({ error: NOT_GLB }, { status: 422 })
        }
        triangles = glbTriangleCount(json)
      }

      // The real person, by full name ("uploaded by Maria López"), even while viewing as the artist.
      const person = await prisma.user.findUnique({
        where: { id: actor.person.id },
        select: { name: true, lastName: true },
      })
      const uploadedByName = person ? `${person.name} ${person.lastName}`.trim() : actor.person.name

      const updated = await prisma.artwork.update({
        where: { id: artwork.id },
        data: {
          rawModelKey: key,
          rawModelFileName: fileName,
          rawModelSizeBytes: size,
          rawModelTriangles: triangles,
          rawModelUploadedAt: new Date(),
          rawModelUploadedByName: uploadedByName,
        },
        select: { rawModelUploadedAt: true },
      })

      if (artwork.rawModelKey && artwork.rawModelKey !== key) {
        await deletePrivateR2Key(artwork.rawModelKey).catch((error) =>
          console.warn('[POST /api/artworks/[id]/raw-model] old scan not removed:', error),
        )
      }

      await recordAudit(actor, {
        action: 'object.raw-upload',
        record: { type: 'artwork', id: artwork.id, label: artwork.title },
        details: { fileName, size: megabytes(size) },
      })

      return NextResponse.json({
        scan: {
          fileName,
          sizeBytes: size,
          triangles,
          uploadedAt: updated.rawModelUploadedAt!.toISOString(),
          uploadedByName,
        },
      })
    }

    return NextResponse.json({ error: 'Invalid request type' }, { status: 400 })
  } catch (error) {
    console.error('[POST /api/artworks/[id]/raw-model] error:', error)
    captureError(error, { flow: 'upload', stage: 'object-raw-scan', level: 'error' })
    return NextResponse.json({ error: 'The 3D scan could not be saved.' }, { status: 500 })
  }
}
