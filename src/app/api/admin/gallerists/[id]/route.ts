import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import {
  cancelGalleristInvite,
  deactivateGallerist,
  makeGallerist,
  reactivateGallerist,
  resendGalleristInvite,
} from '@/lib/gallerists/management'
import { loadGalleristDetail } from '@/lib/gallerists/team'
import { captureError } from '@/lib/observability/captureError'

/** One gallerist (docs/gallerists G6, admin-gallerist-detail). */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { actor, error } = await requirePermission('gallerist.manage')
  if (error) return error
  const detail = await loadGalleristDetail(actor.id, (await context.params).id)
  if (!detail) return NextResponse.json({ error: 'Gallerist not found' }, { status: 404 })
  return NextResponse.json(detail)
}

/**
 * `{ action: 'deactivate' | 'reactivate' | 'resend-invite' | 'cancel-invite' }`, or
 * `{ action: 'make', artistIds? }`: an account already in the gallery becomes a gallerist now.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { actor, error } = await requirePermission('gallerist.manage')
  if (error) return error
  try {
    const galleristId = (await context.params).id
    const body = (await request.json().catch(() => ({}))) as {
      action?: unknown
      artistIds?: unknown
    }
    const args = { actor, galleristId }
    const artistIds = Array.isArray(body.artistIds)
      ? body.artistIds.filter((id): id is string => typeof id === 'string')
      : []
    const result =
      body.action === 'make'
        ? await makeGallerist({ actor, userId: galleristId, artistIds })
        : body.action === 'deactivate'
          ? await deactivateGallerist(args)
          : body.action === 'reactivate'
            ? await reactivateGallerist(args)
            : body.action === 'resend-invite'
              ? await resendGalleristInvite({ ...args, origin: request.nextUrl.origin })
              : body.action === 'cancel-invite'
                ? await cancelGalleristInvite(args)
                : null
    if (!result) return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result)
  } catch (err) {
    console.error('[POST /api/admin/gallerists/[id]] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-status', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
