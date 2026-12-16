import { NextResponse, type NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { editLockError } from '@/lib/gallerists/editLocks'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { PACKING_FILE_MAX_BYTES } from '@/lib/uniqueSales/packing'
import {
  addPackingPhoto,
  readPackingPhoto,
  removePackingPhoto,
  type PackingResult,
} from '@/lib/uniqueSales/packingStore'
import { canBeUnique } from '@/lib/uniqueSales/piece'

export const dynamic = 'force-dynamic'
/** A large photo is read and saved again. */
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

/**
 * Photos of how an original is packed (docs/unique-sales UQ8), for whoever may edit the artwork: its
 * artist, or their gallerist or the super admin for them. Private: no visitor, no other artist. Each
 * one is stored at once, as the piece's other photos.
 */
async function gate(context: Context, { changes }: { changes: boolean }) {
  const { id } = await context.params
  const actor = await getActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const artwork = await prisma.artwork.findUnique({
    where: { id },
    select: { userId: true, artworkType: true },
  })
  if (!artwork || !canBeUnique(artwork.artworkType)) {
    return { error: NextResponse.json({ error: 'Artwork not found' }, { status: 404 }) }
  }
  const { error } = await requireOwnership(artwork.userId)
  if (error) return { error }
  // docs/gallerists G3: not while someone else edits it.
  const editing = changes ? await editLockError(actor, 'artwork', id) : null
  return editing ? { error: editing } : { id, personId: actor.person.id }
}

const answer = (result: PackingResult) =>
  result.ok
    ? NextResponse.json({ photos: result.photos })
    : NextResponse.json({ error: result.error }, { status: result.status })

const failed = (error: unknown) => {
  captureError(error, { flow: 'upload', stage: 'packing' })
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}
const photoIn = (request: NextRequest) => request.nextUrl.searchParams.get('photo') ?? ''

/** ?photo=<id>: the picture itself. */
export async function GET(request: NextRequest, context: Context) {
  try {
    const allowed = await gate(context, { changes: false })
    if (allowed.error) return allowed.error
    const photo = await readPackingPhoto(allowed.id, photoIn(request))
    if (!photo) return NextResponse.json({ error: 'That photo isn’t there.' }, { status: 404 })
    return new NextResponse(new Uint8Array(photo), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    return failed(error)
  }
}

/** A form { file }. */
export async function POST(request: NextRequest, context: Context) {
  try {
    const allowed = await gate(context, { changes: true })
    if (allowed.error) return allowed.error
    const { success } = await rateLimit({
      name: 'packing-photo-upload',
      key: allowed.personId,
      limit: 60,
      windowSeconds: 3600,
    })
    if (!success) {
      return NextResponse.json({ error: 'Too many uploads. Try again shortly.' }, { status: 429 })
    }
    const file = (await request.formData().catch(() => null))?.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Choose a photo.' }, { status: 400 })
    }
    if (file.size > PACKING_FILE_MAX_BYTES) {
      return NextResponse.json({ error: 'Keep the photo under 4 MB.' }, { status: 400 })
    }
    return answer(await addPackingPhoto(allowed.id, Buffer.from(await file.arrayBuffer())))
  } catch (error) {
    return failed(error)
  }
}

/** ?photo=<id>. */
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const allowed = await gate(context, { changes: true })
    if (allowed.error) return allowed.error
    return answer(await removePackingPhoto(allowed.id, photoIn(request)))
  } catch (error) {
    return failed(error)
  }
}
