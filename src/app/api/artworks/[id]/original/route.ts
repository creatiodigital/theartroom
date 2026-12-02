import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { can } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { extractR2KeyFromUrl, getPresignedPrivateDownloadUrl } from '@/lib/r2'

/**
 * Download original (docs/gallerists G5): the admin only, from the artwork editor or an order
 * page (`from: 'order'`). Logged BEFORE the link is issued (strict: no log, no link). A master
 * since G5 gets a signed 5-minute link from the private bucket under its file name; one from
 * before G5 the same from the main bucket, where it stays until it's moved.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    if (!can(actor.role, 'original.download')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = (await request.json().catch(() => null)) as { from?: unknown } | null
    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        originalKey: true,
        originalImageUrl: true,
        originalFileName: true,
      },
    })
    if (!artwork) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    if (!artwork.originalKey && !artwork.originalImageUrl) {
      return NextResponse.json({ error: 'There is no original to download.' }, { status: 404 })
    }

    const fileName =
      artwork.originalFileName ??
      artwork.originalImageUrl?.split('/').pop() ??
      artwork.originalKey?.split('/').pop() ??
      'original'
    await recordAudit(
      actor,
      {
        action: 'original.download',
        record: { type: 'artwork', id: artwork.id, label: artwork.title },
        details: { fileName, ...(body?.from === 'order' && { via: 'order' }) },
      },
      { strict: true },
    )

    const legacyKey = artwork.originalKey ? null : extractR2KeyFromUrl(artwork.originalImageUrl!)
    const url = artwork.originalKey
      ? await getPresignedPrivateDownloadUrl(artwork.originalKey, fileName)
      : legacyKey
        ? await getPresignedPrivateDownloadUrl(legacyKey, fileName, 300, 'public')
        : artwork.originalImageUrl!
    return NextResponse.json({ url })
  } catch (error) {
    console.error('[POST /api/artworks/[id]/original] error:', error)
    captureError(error, { flow: 'upload', stage: 'original-download', level: 'error' })
    return NextResponse.json({ error: 'The download could not start.' }, { status: 500 })
  }
}
