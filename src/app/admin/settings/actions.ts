'use server'

/**
 * Site-wide settings the admin changes: the purchases kill switch (dashboard), the gallery's
 * commissions on prints and the originals' terms (Sales › Pricing) — see SiteSettings in
 * schema.prisma.
 */
import { revalidatePath } from 'next/cache'

import { requireAdminAction } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { isValidGalleryCommissionPct } from '@/lib/galleryCommission'
import { getPurchasesPaused, setGalleryCommissions, setPurchasesPaused } from '@/lib/settings'
import { captureError } from '@/lib/observability/captureError'
import { saveSaleTerms, type SaveSaleTermsResult } from '@/lib/uniqueSales/saleTerms'
import {
  saveOriginalsOnSale,
  type SaveOriginalsOnSaleResult,
} from '@/lib/uniqueSales/saveOriginalsOnSale'
import {
  saveOriginalsPricing,
  type SaveOriginalsPricingResult,
} from '@/lib/uniqueSales/saveOriginalsPricing'

type SettingsResult = { ok: true; paused: boolean } | { ok: false; error: string }

export async function getPurchasesPausedState(): Promise<SettingsResult> {
  const guard = await requireAdminAction()
  if (!guard.ok) return { ok: false, error: guard.error }
  try {
    return { ok: true, paused: await getPurchasesPaused() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to read settings.' }
  }
}

/**
 * Flip the emergency kill switch. Takes effect on the next request for every
 * public purchase surface (they all read the flag per request) — no deploy,
 * no per-artwork changes.
 */
export async function togglePurchasesPaused(paused: boolean): Promise<SettingsResult> {
  const guard = await requireAdminAction()
  if (!guard.ok) return { ok: false, error: guard.error }
  try {
    await setPurchasesPaused(paused)
    return { ok: true, paused }
  } catch (err) {
    captureError(err, { flow: 'admin', stage: 'toggle-purchases-paused' })
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update settings.' }
  }
}

type CommissionResult =
  | { ok: true; pct: number; limitedPct: number; changedAt: string }
  | { ok: false; error: string }

/**
 * Sales › Pricing (pricing.md): set the gallery's commissions, one for open editions and one for
 * limited editions (owner 2026-11-20), saved together. Every price on the site, cart re-prices at
 * checkout and new payment intents use them from the next request; placed orders keep their stored
 * prices and artists' payouts don't change. Records who and when.
 */
export async function saveGalleryCommission(pcts: {
  pct: number
  limitedPct: number
}): Promise<CommissionResult> {
  const guard = await requireAdminAction()
  if (!guard.ok) return { ok: false, error: guard.error }
  const { pct, limitedPct } = pcts ?? {}
  if (!isValidGalleryCommissionPct(pct) || !isValidGalleryCommissionPct(limitedPct)) {
    return { ok: false, error: 'Enter a percentage from 0 to 100, with one decimal at most.' }
  }
  try {
    const changedAt = await setGalleryCommissions({ pct, limitedPct }, guard.session.user.id)
    return { ok: true, pct, limitedPct, changedAt: changedAt.toISOString() }
  } catch (err) {
    captureError(err, { flow: 'admin', stage: 'save-gallery-commission' })
    return { ok: false, error: 'The commission wasn’t saved. Please try again.' }
  }
}

/**
 * Sales › Pricing › Originals (docs/unique-sales UQ2): the general commission, taken out of the
 * piece's price, and the Buy original cap. The super admin only (checked in saveOriginalsPricing).
 */
export async function saveOriginalsTerms(input: {
  commissionPct: number | null
  buyNowCapCents: number
}): Promise<SaveOriginalsPricingResult> {
  try {
    return await saveOriginalsPricing(await getActor(), input)
  } catch (err) {
    captureError(err, { flow: 'admin', stage: 'save-originals-pricing' })
    return { ok: false, error: 'The originals’ terms weren’t saved. Please try again.' }
  }
}

/**
 * Sales › Pricing › Selling an original (docs/unique-sales UQ9): the insurance rate, a cost of the
 * gallery, and the bank details buyers pay to. The super admin only (checked in saveSaleTerms).
 */
export async function saveOriginalsSaleTerms(input: {
  insurancePct: number | null
  bank: { accountName: string; iban: string; bic: string; bankName: string }
}): Promise<SaveSaleTermsResult> {
  try {
    return await saveSaleTerms(await getActor(), input)
  } catch (err) {
    captureError(err, { flow: 'admin', stage: 'save-sale-terms' })
    return { ok: false, error: 'It wasn’t saved. Please try again.' }
  }
}

/**
 * Sales › Pricing › Selling an original, Originals on sale (docs/unique-sales UQ16): the launch
 * switch. The super admin only (checked in saveOriginalsOnSale). Every page already made is made
 * again, so the menu, the footer and the sitemap follow at once.
 */
export async function setOriginalsOnSale(onSale: boolean): Promise<SaveOriginalsOnSaleResult> {
  try {
    const res = await saveOriginalsOnSale(await getActor(), onSale)
    if (res.ok) revalidatePath('/', 'layout')
    return res
  } catch (err) {
    captureError(err, { flow: 'admin', stage: 'save-originals-on-sale' })
    return { ok: false, error: 'It wasn’t saved. Please try again.' }
  }
}
