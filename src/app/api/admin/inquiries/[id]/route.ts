import { NextResponse, type NextRequest } from 'next/server'

import { getActor, requirePermission } from '@/lib/gallerists/actor'
import { DELETE_INQUIRY_REFUSED } from '@/lib/gallerists/permissions'
import { deleteInquiry, setInquiryHandled } from '@/lib/inquiry/inquiries'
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

/** DELETE: the inquiry goes for good, when who sent it asks us to. The super admin only. */
export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { error } = await requirePermission('original.control')
  if (error) return error
  try {
    const result = await deleteInquiry(await getActor(), (await context.params).id)
    if (result === 'refused') {
      return NextResponse.json({ error: DELETE_INQUIRY_REFUSED }, { status: 403 })
    }
    return result === 'deleted'
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'This inquiry isn’t there any more.' }, { status: 404 })
  } catch (failure) {
    captureError(failure, { flow: 'admin', stage: 'inquiry-delete' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
