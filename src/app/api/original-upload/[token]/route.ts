import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { roleOf } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import { isSafeMasterKey, startMasterUpload, storeMaster } from '@/lib/originals/masters'
import { claimUploadLink, findUploadLink } from '@/lib/originals/uploadLinks'
import prisma from '@/lib/prisma'
import { deletePrivateR2Key } from '@/lib/r2'

// The same work as the signed-in upload's `complete` (lib/originals/masters).
export const maxDuration = 60

const GONE = 'This upload link doesn’t work anymore.'

/**
 * The artist's upload link, no login (docs/gallerists G5, originals-upload-page): the token in the
 * address is the only key, and it opens one artwork's image upload, once.
 *  1. `{ type: 'request-upload', contentType, fileSize }` → a presigned PUT into the private bucket.
 *  2. `{ type: 'complete', originalKey, fileName }` → the link is taken (only one request ever
 *     wins it), the master stored as from the editor; on failure the link is given back.
 * A used, canceled, expired or unknown link answers 410.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params
    const link = await findUploadLink(token)
    if (!link?.open) return NextResponse.json({ error: GONE }, { status: 410 })

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (body?.type === 'request-upload') {
      const started = await startMasterUpload(link.artworkId, body.contentType, body.fileSize)
      if (!started.ok) {
        return NextResponse.json({ error: started.error }, { status: started.status })
      }
      return NextResponse.json({
        presignedUrl: started.presignedUrl,
        originalKey: started.originalKey,
      })
    }

    if (body?.type !== 'complete') {
      return NextResponse.json({ error: 'Invalid request type' }, { status: 400 })
    }
    if (!isSafeMasterKey(body.originalKey, link.artworkId)) {
      return NextResponse.json({ error: 'Invalid originalKey' }, { status: 400 })
    }

    const artwork = await prisma.artwork.findUnique({
      where: { id: link.artworkId },
      select: {
        title: true,
        originalKey: true,
        user: {
          select: { id: true, name: true, lastName: true, userType: true, galleristStatus: true },
        },
      },
    })
    if (!artwork) return NextResponse.json({ error: GONE }, { status: 410 })

    const claim = await claimUploadLink(link.id)
    if (!claim.ok) {
      // Another upload took the link first: this file has nowhere to go (never the live master,
      // which the key could name).
      if (body.originalKey !== artwork.originalKey) {
        await deletePrivateR2Key(body.originalKey).catch(() => {})
      }
      return NextResponse.json({ error: GONE }, { status: 410 })
    }

    const artist = artwork.user
    const stored = await storeMaster({
      artworkId: link.artworkId,
      key: body.originalKey,
      fileName: body.fileName,
      uploadedByName: `${artist.name} ${artist.lastName}`.trim(),
    }).catch(async (error: unknown) => {
      await claim.release()
      throw error
    })
    if (!stored.ok) {
      await claim.release()
      return NextResponse.json({ error: stored.error }, { status: stored.status })
    }

    // Logged as the artist, who used the link.
    const asArtist: Actor = {
      id: artist.id,
      userType: artist.userType,
      role: roleOf(artist),
      name: artist.name,
      as: null,
      asName: null,
    }
    await recordAudit(asArtist, {
      action: 'artwork.upload',
      record: { type: 'artwork', id: link.artworkId, label: artwork.title },
      details: { what: 'image', via: 'upload-link', fileName: stored.facts.originalFileName },
    })

    const { originalFileName, originalWidth, originalHeight, originalSizeBytes } = stored.facts
    return NextResponse.json({ originalFileName, originalWidth, originalHeight, originalSizeBytes })
  } catch (error) {
    console.error('[POST /api/original-upload/[token]] error:', error)
    captureError(error, { flow: 'upload', stage: 'original-upload-link', level: 'error' })
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
