'use server'

import { listArtistSales, type ArtistSaleRow } from '@/lib/artistSales/listArtistSales'
import { getEffectiveUserId } from '@/lib/authUtils'

/**
 * The signed-in artist's Print sales (docs/artist-sales/README.md, S1). Under impersonation, the
 * impersonated artist's, as on the other studio pages. Never another user's: the id comes from the
 * session, not from the caller.
 */
export async function getMySales(): Promise<
  { ok: true; rows: ArtistSaleRow[] } | { ok: false; error: string }
> {
  const { userId, error } = await getEffectiveUserId()
  if (error || !userId) return { ok: false, error: 'Not signed in.' }

  try {
    return { ok: true, rows: await listArtistSales(userId) }
  } catch (err) {
    console.error('[sales.getMySales] failed:', err instanceof Error ? err.name : 'unknown')
    return { ok: false, error: 'Could not load your sales. Refresh the page to try again.' }
  }
}
