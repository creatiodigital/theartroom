import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { editLockError } from '@/lib/gallerists/editLocks'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { setOriginalAvailability } from '@/lib/uniqueSales/pieceStore'

/**
 * "Available for sale" on an original on sale (owner, 2026-12-14), stored at once and not with the
 * editor's Save: forgetting to save would leave a piece sold elsewhere on sale here. The artist, or
 * their gallerist or the owner for them.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: { id: true, userId: true, title: true },
    })
    if (!artwork) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    const { error: authError } = await requireOwnership(artwork.userId)
    if (authError) return authError
    // docs/gallerists G3: not while someone else edits it.
    const editing = await editLockError(actor, 'artwork', id)
    if (editing) return editing

    const { available } = (await request.json().catch(() => ({}))) as { available?: unknown }
    if (typeof available !== 'boolean') {
      return NextResponse.json({ error: 'That could not be read.' }, { status: 400 })
    }
    const result = await setOriginalAvailability(actor, artwork, available)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 409 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'original-availability' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
