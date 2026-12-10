import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { recordUnblock } from '@/lib/artwork/priceAudit'
import { requireOwnership } from '@/lib/authUtils'
import { forbidden, getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'

/**
 * "Unblock artwork". Reverses the "Start selling" lock (`editionLocked = false`): the work is no
 * longer on sale (lib/artwork/onSale), so its artist may change its price and edition type again,
 * or delete it (docs/price-lock P4), until it goes on sale again. Artists never call this.
 *
 * Who (docs/price-lock P1): an OPEN edition, the admin or a gallerist for an artist she manages
 * (`price.change`, viewing as the artist); a LIMITED work, the admin only (`limited.change`,
 * emergencies: the editor asks first). Logged in the audit log.
 *
 * Note: this does NOT un-publish variants or delete already-materialized
 * edition numbers — it only re-opens the config for editing. An admin
 * changing a limited edition that has sold copies must reconcile the
 * ledger by hand.
 */
export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: { id: true, userId: true, title: true, editionType: true },
    })
    if (!artwork) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })

    const limited = artwork.editionType === 'limited'
    if (actor.role !== 'admin') {
      if (limited || !can(actor.role, 'price.change')) {
        return forbidden(
          limited
            ? 'Only The Art Room can unblock a limited edition.'
            : 'Only The Art Room or your gallerist can unblock this work.',
        )
      }
      // A gallerist: only for an artist she manages, viewing as them (as every studio edit).
      const { error: authError } = await requireOwnership(artwork.userId)
      if (authError) return authError
    }

    await prisma.artwork.update({ where: { id }, data: { editionLocked: false } })
    await recordUnblock(actor, artwork, limited ? 'Limited edition' : 'Open edition')

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[POST /api/artworks/[id]/unblock-edition] error:', error)
    return NextResponse.json({ error: 'Failed to unblock artwork.' }, { status: 500 })
  }
}
