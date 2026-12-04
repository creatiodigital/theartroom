import { NextResponse } from 'next/server'

import { getGalleristView } from '@/lib/gallerists/actor'
import { loadGalleristOverview } from '@/lib/gallerists/overview'

export const dynamic = 'force-dynamic'

/**
 * GET /api/gallerist/overview — the gallerist's own artist account, the artists she manages and
 * their exhibitions (docs/gallerists G1). Nothing else, ever: the scope is the signed-in
 * gallerist's (or, for an admin viewing as a gallerist, that gallerist's). Anyone else: 403.
 */
export async function GET() {
  const view = await getGalleristView()
  if (!view) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return NextResponse.json(await loadGalleristOverview(view.gallerist.id))
}
