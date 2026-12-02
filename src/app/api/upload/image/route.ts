import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { auth } from '@/auth'
import { actorFromSession, seesOwnerView, withoutOriginalLocation } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { editLockError } from '@/lib/gallerists/editLocks'
import { captureError } from '@/lib/observability/captureError'
import { fullNameOf, isSafeMasterKey, startMasterUpload, storeMaster } from '@/lib/originals/masters'
import prisma from '@/lib/prisma'

/**
 * Without this, Vercel applies its low platform default and the `complete`
 * phase 504s — which is exactly what happened in production on 2026-08-25 with
 * an 8.9 MB / 6000×6000 JPEG that processed in ~1.9 s locally against the same
 * R2 bucket.
 *
 * The work here is genuinely expensive and, crucially, its cost barely tracks
 * the uploaded file's size: JPEG decode uses shrink-on-load, so what dominates
 * is a cold-start load of sharp's native bindings plus the fixed WebP encodes at
 * 2048² in `processImage`. That is why a 160 MB upload succeeded two days before
 * an 8.9 MB one failed — the route had always sat at the edge of the default
 * budget, and only the warm/cold difference decided which side it landed on.
 *
 * 60 s is generous for a route a signed-in artist triggers by hand, and still
 * well under Vercel's ceiling.
 */
export const maxDuration = 60

/**
 * An artwork's image, uploaded once at full size (docs/gallerists G5, decision 7; the work itself
 * is `lib/originals/masters`):
 *
 *  1. `{ type: 'request-upload', artworkId, contentType, fileSize }` → a presigned PUT into the
 *     PRIVATE bucket and the key minted for it.
 *  2. The browser PUTs the master straight there.
 *  3. `{ type: 'complete', artworkId, originalKey, fileName }` → the server reads the master from
 *     the private bucket (never a URL from the client: no SSRF, no substitution), makes the web
 *     image, stores the print sizes and the Original received card.
 *
 * The owner, whoever views as them, or an admin; not while someone else edits the artwork (G3).
 * No reply carries a master's address.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }
    const actor = actorFromSession(session)
    if (body.type !== 'request-upload' && body.type !== 'complete') {
      return NextResponse.json({ error: 'Invalid request type' }, { status: 400 })
    }

    const { artworkId } = body
    if (typeof artworkId !== 'string' || !artworkId) {
      return NextResponse.json({ error: 'Missing artworkId' }, { status: 400 })
    }
    const artwork = await prisma.artwork.findUnique({
      where: { id: artworkId },
      select: { userId: true, title: true },
    })
    if (!artwork) {
      return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    }
    // The owner, whoever views as them, or an admin (lib/gallerists/actor).
    if (!seesOwnerView(actor, artwork.userId)) {
      return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
    }
    // docs/gallerists G3: not while someone else is editing the artwork.
    const editing = await editLockError(actor, 'artwork', artworkId)
    if (editing) return editing

    if (body.type === 'request-upload') {
      const started = await startMasterUpload(artworkId, body.contentType, body.fileSize)
      if (!started.ok) {
        return NextResponse.json({ error: started.error }, { status: started.status })
      }
      return NextResponse.json({
        presignedUrl: started.presignedUrl,
        originalKey: started.originalKey,
      })
    }

    const { originalKey } = body
    if (!isSafeMasterKey(originalKey, artworkId)) {
      return NextResponse.json({ error: 'Invalid originalKey' }, { status: 400 })
    }

    // Step timing, emitted as it goes: a function killed by FUNCTION_INVOCATION_TIMEOUT never
    // reaches its catch block, so the log is the only evidence of WHERE it died (2026-08-25).
    const t0 = Date.now()
    let last = t0
    const log = (step: string) => {
      const now = Date.now()
      console.log(`[upload/image] ${step}: ${now - last}ms (total ${now - t0}ms)`)
      last = now
    }

    const stored = await storeMaster({
      artworkId,
      key: originalKey,
      fileName: body.fileName,
      uploadedByName: await fullNameOf(actor!.id, actor!.name),
      log,
    })
    if (!stored.ok) {
      return NextResponse.json({ error: stored.error }, { status: stored.status })
    }

    await recordAudit(actor, {
      action: 'artwork.upload',
      record: { type: 'artwork', id: artworkId, label: artwork.title },
      details: { what: 'image', fileName: stored.facts.originalFileName },
    })

    return NextResponse.json(
      withoutOriginalLocation(actor, { ...stored.facts, originalImageUrl: null }),
    )
  } catch (error) {
    // Never leak raw error messages to the client — DNS failures,
    // ECONNREFUSED with port info, etc. would turn this endpoint into a
    // network oracle. Log the full detail server-side only.
    console.error('[POST /api/upload/image] error:', error)
    captureError(error, {
      flow: 'upload',
      stage: 'artwork-image',
      level: 'error',
      fingerprint: ['upload:artwork-image-failed'],
    })
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
}
