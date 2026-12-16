import type { NextRequest } from 'next/server'

import { isSaleStatus } from '@/lib/uniqueSales/sale'
import { ensureSaleDocuments } from '@/lib/uniqueSales/saleDocuments'
import { signerOf } from '@/lib/uniqueSales/saleEvents'
import { cancelPaymentLink, createPaymentLink } from '@/lib/uniqueSales/salePayment'
import { markArtistPaid, releaseSalePayout } from '@/lib/uniqueSales/salePayout'
import { bodyOf, changeSale } from '@/lib/uniqueSales/saleRoute'
import { addSaleNote, askArtistAgain, moveSale, updateSale } from '@/lib/uniqueSales/saleWrite'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/** PATCH: a save from one of the record's panels, only the fields sent. The super admin only. */
export async function PATCH(request: NextRequest, context: Context) {
  return changeSale('sale-update', async (actor) =>
    updateSale(actor, (await context.params).id, await bodyOf(request)),
  )
}

/**
 * POST { action }: what the record's buttons do (docs/unique-sales UQ11–UQ13). The super admin only.
 * - move { from, to, deliveredOn? } · note { message } · create-link · close-link
 * - ask-artist: ask the artist again whether it's available (UQ18)
 * - make-documents: the certificate and the thank-you letter, if they weren't made at payment (UQ20)
 * - pay-by-stripe · paid-by-hand { method, reference? }: the artist's share
 */
export async function POST(request: NextRequest, context: Context) {
  return changeSale('sale-action', async (actor) => {
    const { id } = await context.params
    const { action, ...input } = await bodyOf(request)
    switch (action) {
      case 'move': {
        const { from, to, deliveredOn } = input
        if (!isSaleStatus(from) || !isSaleStatus(to)) break
        return moveSale(actor, id, { from, to, deliveredOn })
      }
      case 'note':
        return addSaleNote(actor, id, input.message)
      case 'ask-artist':
        return askArtistAgain(actor, id)
      case 'make-documents': {
        const made = await ensureSaleDocuments(id, await signerOf(actor))
        return made.ok ? { ok: true } : made
      }
      case 'create-link':
        return createPaymentLink(actor, id)
      case 'close-link':
        return cancelPaymentLink(actor, id)
      case 'pay-by-stripe':
        return releaseSalePayout(actor, id)
      case 'paid-by-hand':
        return markArtistPaid(actor, id, input)
    }
    return { ok: false, status: 400, error: 'Unknown action.' }
  })
}
