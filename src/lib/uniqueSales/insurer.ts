/**
 * Where our insurer covers an original from (docs/unique-sales/BUILD.md › Insurance, UQ8): THE one
 * list of its countries, to change when its terms do. Never written out in a text. No original ships
 * uninsured, so this decides which can be bought at once. Client-safe.
 */

/** Shipments from here are covered to any country, this one included. */
const COVERED_EVERYWHERE = [
  ...['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU'],
  ...['IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'],
  'GB',
  'US',
]
/** Only shipments to another country. */
const COVERED_ABROAD = ['AU', 'CA', 'CH', 'HK', 'IL', 'JP', 'KR', 'NO', 'NZ', 'SG']

export type InsurerCover = 'everywhere' | 'abroad' | 'none'

/** By ISO code. A country on neither list, or none at all, isn't covered. */
export function coverFrom(country: string | null | undefined): InsurerCover {
  if (!country) return 'none'
  if (COVERED_EVERYWHERE.includes(country)) return 'everywhere'
  return COVERED_ABROAD.includes(country) ? 'abroad' : 'none'
}

/**
 * May this buyer buy it at once, as far as the insurer goes? Checkout asks this with the delivery
 * country (phase 5); the pages, which don't know the buyer, ask only `coverFrom`.
 */
export function canBuyAtOnce({ from, to }: { from: string | null; to: string }): boolean {
  const cover = coverFrom(from)
  return cover === 'everywhere' || (cover === 'abroad' && from !== to)
}

/**
 * What the buyer is told, always in these words (owner, 2026-12-14): How to buy, and later the
 * delivery email and the damage form. Without the packaging, a claim for hidden damage is refused.
 */
export const KEEP_PACKAGING =
  'Keep all the packaging (box, wrapping, corners) until we confirm everything is fine, or until any claim is settled. The insurer needs it.'
