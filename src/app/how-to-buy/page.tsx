import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { HowToBuyPage } from '@/components/howToBuy'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { publicPageMetadata } from '@/lib/seo/pageMetadata'
import { getOriginalsPricing, originalsOnSale } from '@/lib/settings'

export const metadata: Metadata = publicPageMetadata({
  path: '/how-to-buy',
  title: 'How to buy · The Art Room',
  description:
    'How to buy an original or a print from The Art Room, an online gallery: inquiries, payment, delivery, damage and returns.',
})

// Per request: the amount is the one in Admin › Sales › Pricing.
export const dynamic = 'force-dynamic'

const HowToBuy = async () => {
  // Not there until originals are on sale to buyers (docs/unique-sales UQ16).
  if (!(await originalsOnSale())) notFound()
  const { buyNowCapCents, readFailed } = await getOriginalsPricing()
  return <HowToBuyPage priceShownUpTo={readFailed ? null : formatDisplayPrice(buyNowCapCents)} />
}

export default HowToBuy
