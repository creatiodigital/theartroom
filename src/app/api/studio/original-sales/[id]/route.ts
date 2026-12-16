import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

import { recordAudit } from '@/lib/gallerists/audit'
import {
  answerInStudio,
  markPacked,
  setPickupDay,
  tickPacking,
} from '@/lib/uniqueSales/artistSaleWrite'
import { bodyOf } from '@/lib/uniqueSales/saleRoute'
import { answerOf, failed, studioSale } from '@/lib/uniqueSales/studioSaleRoute'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/**
 * POST { action } from the artist's sale page (docs/unique-sales UQ18, UQ19, UQ21):
 * - answer { answer, pickupDate? } · pickup-day { pickupDate } · tick { item, checked } · packed
 * Someone acting for the artist (their gallerist, an admin) is logged in the audit log too.
 */
export async function POST(request: NextRequest, context: Context) {
  try {
    const found = await studioSale((await context.params).id)
    if (found instanceof NextResponse) return found
    const { signer, sale } = found
    const { action, ...input } = await bodyOf(request)
    const result =
      action === 'answer'
        ? await answerInStudio(signer, sale.id, {
            answer: input.answer,
            pickupDate: input.pickupDate,
          })
        : action === 'pickup-day'
          ? await setPickupDay(signer, sale.id, input.pickupDate)
          : action === 'tick'
            ? await tickPacking(sale.id, input.item, input.checked)
            : action === 'packed'
              ? await markPacked(signer, sale.id)
              : null
    if (!result) return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    if (result.ok && found.forArtist && (action === 'answer' || action === 'packed')) {
      await recordAudit(found.actor, {
        action: 'sale.for-artist',
        record: { type: 'artwork', id: sale.artworkId, label: sale.title },
        details: {
          sale: `${sale.ref}: ${action === 'packed' ? 'marked as packed' : `answered ${input.answer === 'available' ? 'available' : 'not available'}`}`,
        },
      })
    }
    return answerOf(result)
  } catch (error) {
    return failed(error, 'studio-sale')
  }
}
