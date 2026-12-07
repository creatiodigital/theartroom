import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { settleBalance } from '@/lib/galleristCut/settle'
import { captureError } from '@/lib/observability/captureError'

/**
 * Settle… (docs/gallerist-cut Q-GC4): records, by hand, how the admin settled a deactivated
 * gallerist's negative cut balance. Admin only (`gallerist.cuts`; an admin viewing as a gallerist
 * is refused). Records only: no email, no money moves.
 *  - POST `{ galleristId, currency, totalCents, settledOn, note }`: `totalCents` is the balance the
 *    admin saw, so a balance that changed meanwhile is refused (409) instead of recorded.
 */
export async function POST(request: NextRequest) {
  const { actor, error } = await requirePermission('gallerist.cuts')
  if (error) return error
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    const result = await settleBalance(actor, {
      galleristId: text(body.galleristId),
      currency: text(body.currency),
      totalCents: Number(body.totalCents),
      settledOn: text(body.settledOn),
      note: text(body.note),
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ id: result.id })
  } catch (err) {
    console.error('[POST /api/admin/gallerist-statements/settle] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-settle', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
