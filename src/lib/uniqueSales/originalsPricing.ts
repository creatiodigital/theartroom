/**
 * The money terms of originals (docs/unique-sales UQ2), pure and client-safe: the Pricing page, the
 * gallerist cut's example and the server's checks all come from here.
 *
 * The opposite of prints (lib/galleryCommission): the piece's price is what the buyer pays, and the
 * gallery's commission is taken OUT of it; the artist earns the rest. Never a rate in here: the
 * percent is the owner's, SiteSettings.originalsCommissionPct (null until they set it).
 */

/** The cap until the owner changes it. Must match SiteSettings.originalsBuyNowCapCents' @default. */
export const DEFAULT_ORIGINALS_BUY_NOW_CAP_CENTS = 200_000

/**
 * A cap stays under €10,000: from there, art sales need identity checks (PLAN.md, "The cap"), which
 * an automatic checkout doesn't do.
 */
const CAP_LIMIT_CENTS = 1_000_000

export const INVALID_BUY_NOW_CAP = 'Enter a whole amount in euros, from 1 to 9,999.'

/** A cap the super admin may save: whole euros, from €1 to €9,999. */
export const isValidBuyNowCapCents = (cents: unknown): cents is number =>
  typeof cents === 'number' &&
  Number.isInteger(cents) &&
  cents > 0 &&
  cents < CAP_LIMIT_CENTS &&
  cents % 100 === 0

/** What the super admin typed, in cents: "2000", "2,000" or "2.000". null when it isn't a cap. */
export function parseBuyNowCap(input: string): number | null {
  const text = input.trim()
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(text)) return null
  const cents = Number(text.replace(/[.,]/g, '')) * 100
  return isValidBuyNowCapCents(cents) ? cents : null
}

/**
 * The piece's price split between the gallery and the artist, to the cent: the commission rounded
 * half up, the artist the rest, so the two always add up to the price. Worked in tenths of a
 * percent, as the cuts are, so no floating-point rounding can move a cent.
 */
export function originalsSplit(priceCents: number, commissionPct: number) {
  const tenths = Math.round(commissionPct * 10)
  const commissionCents = Math.floor((priceCents * tenths + 500) / 1000)
  return { commissionCents, artistCents: priceCents - commissionCents }
}
