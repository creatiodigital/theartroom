import { NextResponse, type NextRequest } from 'next/server'

import { rateLimit } from '@/lib/rateLimit'
import { ARTIST_DOCUMENTS } from '@/lib/uniqueSales/artistSale'
import {
  addSalePackingPhoto,
  readSalePackingPhoto,
  removeSalePackingPhoto,
  uploadArtistInvoice,
} from '@/lib/uniqueSales/artistSaleWrite'
import { DOCUMENT_MAX_BYTES } from '@/lib/uniqueSales/saleView'
import { saleDocumentUrl } from '@/lib/uniqueSales/saleWrite'
import { answerOf, failed, studioSale } from '@/lib/uniqueSales/studioSaleRoute'

export const dynamic = 'force-dynamic'
/** A large photo is read and saved again. */
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

/**
 * The files of the artist's sale page (docs/unique-sales UQ19–UQ21), for the artist or whoever views
 * their studio as them:
 * - GET ?photo=<id>: a packing photo · ?document=<id>: the certificate or the letter, never an invoice
 * - POST form { kind: photo, step, file } | { kind: invoice, file } · DELETE ?photo=<id>
 */
export async function GET(request: NextRequest, context: Context) {
  try {
    const found = await studioSale((await context.params).id)
    if (found instanceof NextResponse) return found
    const params = request.nextUrl.searchParams
    const photo = params.get('photo')
    if (photo !== null) {
      const bytes = await readSalePackingPhoto(found.sale.id, photo)
      if (!bytes) return NextResponse.json({ error: 'That photo isn’t there.' }, { status: 404 })
      return new NextResponse(new Uint8Array(bytes), {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
      })
    }
    const url = await saleDocumentUrl(found.sale.id, params.get('document') ?? '', ARTIST_DOCUMENTS)
    if (!url) return NextResponse.json({ error: 'That file isn’t there.' }, { status: 404 })
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return failed(error, 'studio-sale-file')
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const found = await studioSale((await context.params).id)
    if (found instanceof NextResponse) return found
    const { success } = await rateLimit({
      name: 'studio-sale-upload',
      key: found.actor.person.id,
      limit: 60,
      windowSeconds: 3600,
    })
    if (!success) {
      return NextResponse.json({ error: 'Too many uploads. Try again shortly.' }, { status: 429 })
    }
    const form = await request.formData().catch(() => null)
    const file = form?.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Choose a file.' }, { status: 400 })
    }
    const kind = form?.get('kind')
    if (kind === 'invoice') {
      if (file.size > DOCUMENT_MAX_BYTES) {
        return NextResponse.json({ error: 'Keep the file under 4 MB.' }, { status: 400 })
      }
      return answerOf(
        await uploadArtistInvoice(found.signer, found.sale.id, {
          name: file.name,
          bytes: Buffer.from(await file.arrayBuffer()),
        }),
      )
    }
    if (file.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: 'Keep each photo under 25 MB.' }, { status: 400 })
    }
    return answerOf(
      await addSalePackingPhoto(
        found.sale.id,
        form?.get('step'),
        Buffer.from(await file.arrayBuffer()),
      ),
    )
  } catch (error) {
    return failed(error, 'studio-sale-upload')
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const found = await studioSale((await context.params).id)
    if (found instanceof NextResponse) return found
    return answerOf(
      await removeSalePackingPhoto(found.sale.id, request.nextUrl.searchParams.get('photo') ?? ''),
    )
  } catch (error) {
    return failed(error, 'studio-sale-photo')
  }
}
