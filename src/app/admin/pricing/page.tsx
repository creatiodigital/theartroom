import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { auth } from '@/auth'
import { AdminPricing } from '@/components/admin/pricing'
import { isAdminOrAbove } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { canSetOriginalsTerms } from '@/lib/gallerists/permissions'
import { getGalleryCommission, getOriginalsPricing, originalsOnSale } from '@/lib/settings'
import { maskIban } from '@/lib/uniqueSales/bankTransfer'
import { getSaleTerms } from '@/lib/uniqueSales/saleTerms'
import { originalsPricingChangedAt } from '@/lib/uniqueSales/saveOriginalsPricing'

export const metadata: Metadata = {
  title: { absolute: 'Pricing — The Art Room Admin' },
  robots: { index: false, follow: false },
}

// The commission as stored right now, never a cached copy.
export const dynamic = 'force-dynamic'

/**
 * Admin › Sales › Pricing (docs/admin-redesign/pricing.md): the gallery's commissions (open and
 * limited editions), and the originals' terms (docs/unique-sales UQ2), which only the super admin
 * changes. Admins only — the proxy keeps /admin to admins, and this page checks again before reading
 * anything.
 */
export default async function AdminPricingPage() {
  const session = await auth()
  if (!isAdminOrAbove(session?.user?.userType)) notFound()

  const [actor, commission, originals, originalsChangedAt, terms, onSale] = await Promise.all([
    getActor(),
    getGalleryCommission(),
    getOriginalsPricing(),
    originalsPricingChangedAt(),
    getSaleTerms(),
    originalsOnSale(),
  ])
  const canSetOriginals = actor !== null && canSetOriginalsTerms(actor)
  return (
    <AdminPricing
      pct={commission.pct}
      limitedPct={commission.limitedPct}
      changedAt={commission.changedAt?.toISOString() ?? null}
      readFailed={commission.readFailed || originals.readFailed}
      originals={{
        commissionPct: originals.commissionPct,
        buyNowCapCents: originals.buyNowCapCents,
        changedAt: originalsChangedAt?.toISOString() ?? null,
      }}
      canSetOriginals={canSetOriginals}
      saleTerms={{
        onSale,
        insurancePct: terms.insurancePct,
        maskedIban: terms.bank && maskIban(terms.bank.iban),
        ...(canSetOriginals && { bank: terms.bank }),
      }}
    />
  )
}
