import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { setCutEnabled } from '@/lib/galleristCut/cutSwitch'
import { requirePermission } from '@/lib/gallerists/actor'
import { captureError } from '@/lib/observability/captureError'

/**
 * The cut switch (docs/gallerist-cut, owner 2026-12-07): PUT `{ enabled: boolean }`. Admin only
 * (`gallerist.cuts`): an admin viewing as a gallerist is the gallerist here, and is refused.
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { actor, error } = await requirePermission('gallerist.cuts')
  if (error) return error
  try {
    const { id } = await params
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    if (typeof body.enabled !== 'boolean') {
      return NextResponse.json({ error: 'Turn the cut on or off.' }, { status: 400 })
    }
    const result = await setCutEnabled(actor, id, body.enabled)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ enabled: body.enabled })
  } catch (err) {
    console.error('[PUT /api/admin/gallerists/[id]/cut] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-cut-switch', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
