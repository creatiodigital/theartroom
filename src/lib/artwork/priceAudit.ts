import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'

import { formatEuros } from './onSale'

/** One price set or changed: the open edition's (no `variant`) or a limited size's. */
export type PriceChange = { variant?: string; from: number | null; to: number | null }

/**
 * docs/price-lock P1: "The audit log records every price set or changed with the old and new
 * amount". One event per price, never coalesced. Server only; a failed write never fails the save.
 */
export async function recordPriceChanges(
  actor: Actor | null,
  artwork: { id: string; title: string | null },
  changes: readonly PriceChange[],
): Promise<void> {
  for (const change of changes) {
    if (change.from === change.to) continue
    await recordAudit(actor, {
      action: 'artwork.price',
      record: { type: 'artwork', id: artwork.id, label: artwork.title },
      details: {
        ...(change.variant && { variant: change.variant }),
        price: `${formatEuros(change.from)} → ${formatEuros(change.to)}`,
      },
    })
  }
}

/** docs/price-lock P1: every unblock (an open edition, a limited work, a limited size). */
export async function recordUnblock(
  actor: Actor | null,
  artwork: { id: string; title: string | null },
  what: string,
): Promise<void> {
  await recordAudit(actor, {
    action: 'artwork.unblock',
    record: { type: 'artwork', id: artwork.id, label: artwork.title },
    details: { what },
  })
}
