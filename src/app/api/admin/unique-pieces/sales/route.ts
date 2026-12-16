import { NextResponse, type NextRequest } from 'next/server'

import { bodyOf, changeSale } from '@/lib/uniqueSales/saleRoute'
import { startSale } from '@/lib/uniqueSales/saleStart'

export const dynamic = 'force-dynamic'

/**
 * POST { artworkId, inquiryId?, buyer, priceCents, shippingCents?, deliveryMethod, riskNote?,
 * paymentMethod }: starts a sale of an original (docs/unique-sales UQ11). The super admin only.
 */
export async function POST(request: NextRequest) {
  return changeSale('sale-start', async (actor) => {
    const result = await startSale(actor, await bodyOf(request))
    return result.ok ? NextResponse.json({ id: result.id, ref: result.ref }) : result
  })
}
