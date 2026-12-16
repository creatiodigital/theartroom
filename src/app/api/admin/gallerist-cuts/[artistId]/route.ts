import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { isCutKind } from '@/lib/galleristCut/cutMath'
import { setArtistCut } from '@/lib/galleristCut/setCut'
import { captureError } from '@/lib/observability/captureError'

/**
 * An artist's cut of the gallery commission (docs/gallerist-cut GC2). Admin only
 * (`gallerist.cuts`): an admin viewing as a gallerist is the gallerist here, and is refused.
 *  - PUT `{ pct, was, kind }`: `pct` 0–100 with at most one decimal; `was` the cut the admin saw
 *    (null = no cut set), so a change made meanwhile is never overwritten; `kind` "prints" (the
 *    default) or "originals", which only the super admin changes (docs/unique-sales UQ2).
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ artistId: string }> },
) {
  const { actor, error } = await requirePermission('gallerist.cuts')
  if (error) return error
  try {
    const { artistId } = await params
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const was = body.was === null ? null : typeof body.was === 'number' ? body.was : undefined
    const kind = body.kind ?? 'prints'
    if (!isCutKind(kind)) return NextResponse.json({ error: 'Unknown cut.' }, { status: 400 })
    const result = await setArtistCut({ actor, artistId, kind, pct: body.pct, was })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ pct: result.pct, changed: result.changed })
  } catch (err) {
    console.error('[PUT /api/admin/gallerist-cuts] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-cut', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
