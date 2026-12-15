import { NextResponse } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor, type Actor } from '@/lib/gallerists/actor'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { studioSigner } from './artistSaleWrite'
import type { SaleResult } from './salePayment'
import type { Signer } from './saleEvents'

/**
 * Every change from an artist's sale page goes through here (docs/unique-sales UQ21): the sale must be
 * the studio's artist's, signed in as them or viewing their studio as them. Server only.
 */

export type StudioSale = {
  actor: Actor
  signer: Signer
  sale: { id: string; ref: string; artworkId: string; artistUserId: string; title: string }
  /** Someone acting for the artist: their gallerist, or an admin. */
  forArtist: boolean
}

const NONE = NextResponse.json({ error: 'This sale isn’t there.' }, { status: 404 })

export async function studioSale(id: string): Promise<StudioSale | NextResponse> {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sale = await prisma.uniqueSale.findUnique({
    where: { id },
    select: { id: true, ref: true, artworkId: true, artistUserId: true, piece: true },
  })
  if (!sale) return NONE
  const { error } = await requireOwnership(sale.artistUserId)
  // Somebody else's sale is as good as none.
  if (error) return NONE
  return {
    actor,
    signer: await studioSigner(actor, sale.artistUserId),
    sale: {
      id: sale.id,
      ref: sale.ref,
      artworkId: sale.artworkId,
      artistUserId: sale.artistUserId,
      title: (sale.piece as { title?: string }).title ?? '',
    },
    forArtist: actor.person.id !== sale.artistUserId,
  }
}

export const answerOf = (result: SaleResult) =>
  result.ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: result.error }, { status: result.status })

export const failed = (error: unknown, stage: string) => {
  captureError(error, { flow: 'admin', stage })
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}
