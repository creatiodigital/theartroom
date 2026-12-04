import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { setManagedBy } from '@/lib/gallerists/management'
import { loadAssignChoices } from '@/lib/gallerists/team'
import { captureError } from '@/lib/observability/captureError'

/**
 * Who manages which artist (docs/gallerists G6): Assign artists…, Move to, Remove from Maria,
 * Managed by. Admin only (`artist.reassign`).
 *  - GET: the pickers' choices (gallerists who can take artists; artists The Art Room manages).
 *  - POST `{ artistIds, galleristId }`: `galleristId` null = back to The Art Room.
 */
export async function GET() {
  const { error } = await requirePermission('artist.reassign')
  if (error) return error
  return NextResponse.json(await loadAssignChoices())
}

export async function POST(request: NextRequest) {
  const { actor, error } = await requirePermission('artist.reassign')
  if (error) return error
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const artistIds = Array.isArray(body.artistIds)
      ? body.artistIds.filter((id): id is string => typeof id === 'string')
      : []
    const galleristId = typeof body.galleristId === 'string' ? body.galleristId : null
    const result = await setManagedBy({ actor, artistIds, galleristId })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ changed: result.changed })
  } catch (err) {
    console.error('[POST /api/admin/managed-by] error:', err)
    captureError(err, { flow: 'admin', stage: 'managed-by', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
