import { getCountryName } from '@/lib/print-providers/dialCodes'

import { canBuyAtOnce, coverFrom } from './insurer'

/**
 * Whether our insurer covers an inquiry's route (docs/unique-sales UQ17), for Admin › Inquiries: from
 * the piece's pickup country (its own address, else the artist's) to where the buyer wants it. The
 * countries only, never an address. The carrier's part comes with phase 4. Client-safe.
 */
export function inquiryRoute(from: string | null, to: string): { covered: boolean; text: string } {
  if (!from) {
    return {
      covered: false,
      text: 'The route can’t be checked: the piece has no pickup address yet.',
    }
  }
  const origin = getCountryName(from)
  const route = `From ${origin} to ${getCountryName(to)}`
  if (canBuyAtOnce({ from, to }))
    return { covered: true, text: `${route}: covered by our insurer.` }
  return {
    covered: false,
    text:
      coverFrom(from) === 'abroad'
        ? `${route}: not covered. From ${origin}, our insurer covers only shipments to another country.`
        : `${route}: not covered. Our insurer doesn’t cover shipments from ${origin}.`,
  }
}
