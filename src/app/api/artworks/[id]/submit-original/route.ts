import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { editLockError } from '@/lib/gallerists/editLocks'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { submitOriginal } from '@/lib/uniqueSales/pieceStore'

/**
 * Send for approval (docs/unique-sales UQ4): `uniqueReview` becomes "submitted". The artist, or
 * their gallerist or the owner for them, once every step is done. Approving is UQ5's.
 */
export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: { id: true, userId: true, title: true, artworkType: true },
    })
    if (!artwork) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    const { error: authError } = await requireOwnership(artwork.userId)
    if (authError) return authError
    // docs/gallerists G3: not while someone else edits it.
    const editing = await editLockError(actor, 'artwork', id)
    if (editing) return editing

    const result = await submitOriginal(actor, artwork)
    if (!result.ok) {
      const { error, missing } = result
      return NextResponse.json({ error, missing }, { status: result.status })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'submit-original' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
