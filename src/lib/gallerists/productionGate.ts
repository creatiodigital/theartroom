import { NextResponse } from 'next/server'

import prisma from '@/lib/prisma'

import { getActor, seesOwnerView, type Actor } from './actor'
import { can } from './permissions'
import { bakeClosedReason } from './production'

/**
 * The bake routes' one guard (start, save, mark checked; owner, 2026-12-04): whoever may work on
 * the exhibition's owner view bakes it (the artist, their gallerist viewing as them, an admin),
 * except while it's marked ready (admins excepted, ./production). 401 signed out; 404 for someone
 * else's exhibition or a missing one (the same answer); 403 without `exhibition.bake`; 409
 * `{ code: 'stage' }` while it's closed.
 */
export async function requireBakeAccess(
  exhibitionId: string,
): Promise<{ actor: Actor; error: null } | { actor: null; error: NextResponse }> {
  const actor = await getActor()
  if (!actor) {
    return { actor: null, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: { userId: true, stage: true },
  })
  if (!exhibition || !seesOwnerView(actor, exhibition.userId)) {
    return {
      actor: null,
      error: NextResponse.json({ error: 'Exhibition not found' }, { status: 404 }),
    }
  }
  if (!can(actor.role, 'exhibition.bake')) {
    return { actor: null, error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  const reason = bakeClosedReason(exhibition, actor.role)
  if (reason) {
    return {
      actor: null,
      error: NextResponse.json({ error: reason, code: 'stage' }, { status: 409 }),
    }
  }
  return { actor, error: null }
}
