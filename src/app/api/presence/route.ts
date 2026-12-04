import { NextResponse } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { touchPresence } from '@/lib/gallerists/editLocks'

export const dynamic = 'force-dynamic'

/**
 * POST /api/presence — a signed-in page is open (docs/gallerists G3: "Active now"). The real
 * person's, whoever they view as. Every PRESENCE_HEARTBEAT_SECONDS from the studio, gallerist and
 * admin shells.
 */
export async function POST() {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await touchPresence(actor.person.id)
  return new NextResponse(null, { status: 204 })
}
