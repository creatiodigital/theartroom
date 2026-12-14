import { NextResponse } from 'next/server'

import { forbidden, getActor, type Actor } from '@/lib/gallerists/actor'
import { canManageOriginalSales, ORIGINAL_SALES_REFUSED } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'

import type { SaleResult } from './salePayment'

/**
 * Every change to a sale of an original goes through here (docs/unique-sales UQ11): the super admin
 * only, and a refusal answered with its own words. Server only.
 */
export async function changeSale(
  stage: string,
  change: (actor: Actor) => Promise<SaleResult | NextResponse>,
): Promise<NextResponse> {
  try {
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canManageOriginalSales(actor)) return forbidden(ORIGINAL_SALES_REFUSED)
    const result = await change(actor)
    if (result instanceof NextResponse) return result
    return result.ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: result.error }, { status: result.status })
  } catch (error) {
    captureError(error, { flow: 'admin', stage })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}

/** The body as an object, whatever was sent. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {}
}
