import type { NextRequest } from 'next/server'

import { changeSale } from '@/lib/uniqueSales/saleRoute'
import { DOCUMENT_MAX_BYTES, isDocumentKind } from '@/lib/uniqueSales/saleView'
import { addSaleDocument } from '@/lib/uniqueSales/saleWrite'

export const dynamic = 'force-dynamic'

/** POST a form { kind, file }: a document of the sale, kept private. The super admin only. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return changeSale('sale-document', async (actor) => {
    const form = await request.formData().catch(() => null)
    const kind = form?.get('kind')
    const file = form?.get('file')
    if (!isDocumentKind(kind) || !(file instanceof File)) {
      return { ok: false, status: 400, error: 'Choose a file.' }
    }
    if (file.size > DOCUMENT_MAX_BYTES) {
      return { ok: false, status: 400, error: 'Keep the file under 4 MB.' }
    }
    return addSaleDocument(actor, (await context.params).id, kind, {
      name: file.name,
      bytes: Buffer.from(await file.arrayBuffer()),
    })
  })
}
