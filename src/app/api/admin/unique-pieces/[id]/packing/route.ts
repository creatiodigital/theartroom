import { NextResponse, type NextRequest } from 'next/server'

import { forbidden, getActor, requirePermission, type Actor } from '@/lib/gallerists/actor'
import { canApproveOriginals, PACKING_APPROVAL_REFUSED } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import {
  approvePacking,
  packingApprovalUrl,
  readPackingPhoto,
  removePackingApproval,
} from '@/lib/uniqueSales/packingStore'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

const failed = (error: unknown) => {
  captureError(error, { flow: 'admin', stage: 'packing-approval' })
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}

/**
 * ?photo=<id> | ?approval=1: how an original is packed, and the insurer's written approval of it
 * (docs/unique-sales UQ8). Any admin, as the piece's review page.
 */
export async function GET(request: NextRequest, context: Context) {
  const { error } = await requirePermission('original.control')
  if (error) return error
  try {
    const { id } = await context.params
    const photoId = request.nextUrl.searchParams.get('photo')
    if (photoId !== null) {
      const photo = await readPackingPhoto(id, photoId)
      if (photo) {
        return new NextResponse(new Uint8Array(photo), {
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
        })
      }
    } else {
      const url = await packingApprovalUrl(id)
      if (url) {
        return NextResponse.redirect(url, {
          status: 302,
          headers: { 'Cache-Control': 'no-store' },
        })
      }
    }
    return NextResponse.json({ error: 'That file isn’t there.' }, { status: 404 })
  } catch (failure) {
    return failed(failure)
  }
}

/** The super admin only. */
async function change(
  work: (actor: Actor) => Promise<{ ok: true } | { ok: false; status: number; error: string }>,
) {
  try {
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canApproveOriginals(actor)) return forbidden(PACKING_APPROVAL_REFUSED)
    const result = await work(actor)
    return result.ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: result.error }, { status: result.status })
  } catch (failure) {
    return failed(failure)
  }
}

/** A form { seen, file }: the approval, and the fingerprint of the packing it's about. */
export async function POST(request: NextRequest, context: Context) {
  return change(async (actor) => {
    const form = await request.formData().catch(() => null)
    const seen = form?.get('seen')
    const file = form?.get('file')
    if (typeof seen !== 'string' || !(file instanceof File)) {
      return { ok: false, status: 400, error: 'Choose a file.' }
    }
    return approvePacking(actor, (await context.params).id, {
      seen,
      file: { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) },
    })
  })
}

export async function DELETE(_request: NextRequest, context: Context) {
  return change(async (actor) => removePackingApproval(actor, (await context.params).id))
}
