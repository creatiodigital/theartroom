import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { markStatementPaid } from '@/lib/galleristCut/statements'
import { captureError } from '@/lib/observability/captureError'

/**
 * Mark paid (docs/gallerist-cut GC4): records a gallerist's closed month as paid. Admin only
 * (`gallerist.cuts`; an admin viewing as a gallerist is refused). Records and emails; never moves
 * money.
 *  - POST `{ galleristId, year, month, currency, totalCents, method, paidOn, reference,
 *    invoiceNumber }`: `totalCents` is the amount the admin saw, so a statement that changed
 *    meanwhile is refused (409) instead of recorded.
 */
export async function POST(request: NextRequest) {
  const { actor, error } = await requirePermission('gallerist.cuts')
  if (error) return error
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    const result = await markStatementPaid(actor, {
      galleristId: text(body.galleristId),
      year: Number(body.year),
      month: Number(body.month),
      currency: text(body.currency),
      totalCents: Number(body.totalCents),
      method: text(body.method),
      paidOn: text(body.paidOn),
      reference: text(body.reference),
      invoiceNumber: text(body.invoiceNumber),
      origin: request.nextUrl.origin,
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ id: result.id, emailed: result.emailed })
  } catch (err) {
    console.error('[POST /api/admin/gallerist-statements] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-statement', level: 'error' })
    return NextResponse.json({ error: 'That didn’t work. Please try again.' }, { status: 500 })
  }
}
