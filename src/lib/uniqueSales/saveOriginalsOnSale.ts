import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canSetOriginalsTerms, ORIGINALS_TERMS_REFUSED } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'

/**
 * The launch switch, Originals on sale (docs/unique-sales UQ16), after the page's confirm. The super
 * admin only, checked here whatever the caller did, and logged with the originals' terms. Server only:
 * the caller refreshes the pages already made.
 */

export type SaveOriginalsOnSaleResult = { ok: true; onSale: boolean } | { ok: false; error: string }

const word = (on: boolean) => (on ? 'on' : 'off')

export async function saveOriginalsOnSale(
  actor: Actor | null,
  onSale: unknown,
): Promise<SaveOriginalsOnSaleResult> {
  if (!actor || !canSetOriginalsTerms(actor)) return { ok: false, error: ORIGINALS_TERMS_REFUSED }
  if (typeof onSale !== 'boolean') return { ok: false, error: 'Choose on or off.' }

  const stored = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsOnSale: true },
  })
  const was = stored?.originalsOnSale ?? false
  if (was === onSale) return { ok: true, onSale }

  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: { originalsOnSale: onSale },
    create: { id: 1, originalsOnSale: onSale },
    select: { id: true },
  })
  await recordAudit(actor, {
    action: 'pricing.originals',
    details: { originalsOnSale: `${word(was)} → ${word(onSale)}` },
  })
  return { ok: true, onSale }
}
