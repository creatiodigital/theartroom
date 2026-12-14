import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canSetOriginalsTerms, ORIGINALS_TERMS_REFUSED } from '@/lib/gallerists/permissions'
import { isValidGalleryCommissionPct } from '@/lib/galleryCommission'
import prisma from '@/lib/prisma'

import {
  DEFAULT_ORIGINALS_BUY_NOW_CAP_CENTS,
  INVALID_BUY_NOW_CAP,
  isValidBuyNowCapCents,
} from './originalsPricing'

/**
 * Save the originals' general commission and Buy original cap (docs/unique-sales UQ2), after the page's
 * confirm. The super admin only, checked here whatever the caller did. The audit log keeps who,
 * when and from → to: "Last changed" reads it. Server only.
 */

export type SaveOriginalsPricingResult =
  | { ok: true; commissionPct: number | null; buyNowCapCents: number; changedAt: string | null }
  | { ok: false; error: string }

export async function saveOriginalsPricing(
  actor: Actor | null,
  input: { commissionPct: unknown; buyNowCapCents: unknown },
): Promise<SaveOriginalsPricingResult> {
  if (!actor || !canSetOriginalsTerms(actor)) return { ok: false, error: ORIGINALS_TERMS_REFUSED }

  const { commissionPct, buyNowCapCents } = input ?? {}
  if (commissionPct !== null && !isValidGalleryCommissionPct(commissionPct)) {
    return { ok: false, error: 'Enter a percentage from 0 to 100, with one decimal at most.' }
  }
  if (!isValidBuyNowCapCents(buyNowCapCents)) return { ok: false, error: INVALID_BUY_NOW_CAP }

  const stored = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsCommissionPct: true, originalsBuyNowCapCents: true },
  })
  const was = {
    commissionPct: stored?.originalsCommissionPct ?? null,
    buyNowCapCents: stored?.originalsBuyNowCapCents ?? DEFAULT_ORIGINALS_BUY_NOW_CAP_CENTS,
  }
  // Empty is only "not set yet": a commission, once set, changes but is never unset.
  if (commissionPct === null && was.commissionPct !== null) {
    return { ok: false, error: 'Enter the commission on originals.' }
  }
  const pctChanged = commissionPct !== was.commissionPct
  const capChanged = buyNowCapCents !== was.buyNowCapCents
  if (!pctChanged && !capChanged) {
    return {
      ok: true,
      ...was,
      changedAt: (await originalsPricingChangedAt())?.toISOString() ?? null,
    }
  }

  const data = { originalsCommissionPct: commissionPct, originalsBuyNowCapCents: buyNowCapCents }
  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
    select: { id: true },
  })
  const pctText = (pct: number | null) => (pct === null ? 'not set' : formatCutPct(pct))
  await recordAudit(actor, {
    action: 'pricing.originals',
    details: {
      ...(pctChanged && {
        originalsCommission: `${pctText(was.commissionPct)} → ${pctText(commissionPct)}`,
      }),
      ...(capChanged && {
        buyNowCap: `${formatDisplayPrice(was.buyNowCapCents)} → ${formatDisplayPrice(buyNowCapCents)}`,
      }),
    },
  })
  return { ok: true, commissionPct, buyNowCapCents, changedAt: new Date().toISOString() }
}

/** When either was last changed, from the audit log; null = never. */
export async function originalsPricingChangedAt(): Promise<Date | null> {
  const last = await prisma.auditEvent.findFirst({
    where: { action: 'pricing.originals' },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  return last?.createdAt ?? null
}
