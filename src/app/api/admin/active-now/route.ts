import { NextResponse } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { loadActiveNow } from '@/lib/gallerists/activeNow'

export const dynamic = 'force-dynamic'

/** GET /api/admin/active-now — the dashboard's Active now (docs/gallerists G3). Admins only. */
export async function GET() {
  const { actor, error } = await requirePermission('presence.view')
  if (error) return error
  return NextResponse.json(await loadActiveNow(actor.id))
}
