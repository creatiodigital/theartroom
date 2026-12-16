import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { forbidden, getActor } from '@/lib/gallerists/actor'
import { canAcceptUniqueTerms, UNIQUE_TERMS_REFUSED } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import { acceptUniqueTerms } from '@/lib/uniqueSales/pieceStore'

/** The artist accepts the unique-piece terms, once for all their pieces (docs/unique-sales UQ4). */
export async function POST(request: NextRequest) {
  try {
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { artistId } = (await request.json().catch(() => ({}))) as { artistId?: unknown }
    if (typeof artistId !== 'string' || !canAcceptUniqueTerms(actor, artistId)) {
      return forbidden(UNIQUE_TERMS_REFUSED)
    }
    await acceptUniqueTerms(actor, artistId)
    return NextResponse.json({ ok: true })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'unique-terms' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
