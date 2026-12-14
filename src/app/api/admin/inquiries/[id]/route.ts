import { NextResponse, type NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { setInquiryHandled } from '@/lib/inquiry/inquiries'
import { captureError } from '@/lib/observability/captureError'

export const dynamic = 'force-dynamic'

/** PATCH { handled }: ticks an inquiry as handled, or not (docs/unique-sales UQ10). Any admin. */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { error } = await requirePermission('original.control')
  if (error) return error
  try {
    const body = (await request.json().catch(() => null)) as { handled?: unknown } | null
    if (typeof body?.handled !== 'boolean') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }
    return (await setInquiryHandled((await context.params).id, body.handled))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'This inquiry isn’t there any more.' }, { status: 404 })
  } catch (failure) {
    captureError(failure, { flow: 'admin', stage: 'inquiry-handled' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
