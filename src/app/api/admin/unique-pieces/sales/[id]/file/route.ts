import { NextResponse, type NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { captureError } from '@/lib/observability/captureError'
import { saleFileUrl } from '@/lib/uniqueSales/saleWrite'

export const dynamic = 'force-dynamic'

/**
 * GET ?document=<id> | ?photo=<number>: opens a private file of the sale, through a link that lasts
 * five minutes. Any admin, as the record itself.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { error } = await requirePermission('original.control')
  if (error) return error
  try {
    const { id } = await context.params
    const document = request.nextUrl.searchParams.get('document')
    const photo = request.nextUrl.searchParams.get('photo')
    const url =
      document !== null
        ? await saleFileUrl(id, { document })
        : photo !== null && /^\d{1,3}$/.test(photo)
          ? await saleFileUrl(id, { photo: Number(photo) })
          : null
    if (!url) return NextResponse.json({ error: 'That file isn’t there.' }, { status: 404 })
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } })
  } catch (failure) {
    captureError(failure, { flow: 'admin', stage: 'sale-file' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
