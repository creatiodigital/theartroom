/**
 * The cheapest a buyer can ACTUALLY complete a purchase of an artwork — the
 * number behind "starting at €X".
 *
 * Any figure shown on a listing has to be a price some real configuration
 * produces. The tempting shortcuts are not:
 *   - the artist's cut is what the ARTIST earns, not what a buyer pays
 *   - artist + gallery is a component of the price, and a loose lower bound:
 *     for `Landscape and River` it reads €140 against a genuine minimum of
 *     €311 — nobody can buy at €140, so advertising it fails at the first
 *     click.
 *
 * What this returns is the quote's ARTWORK LINE:
 *
 *     artist + gallery commission + print base(size) + COA/gallery letter
 *
 * The commission is the owner's setting, one for open and one for limited editions, so every
 * function here takes its rate (`galleryRate`, or both as `galleryRates` where the edition type
 * decides; read once per request on the server) rather than knowing a number.
 *
 * excluding shipping and VAT, both of which depend on the buyer's destination
 * and so cannot be known on a listing. Excluding shipping is an ordinary shop
 * convention; excluding VAT is the part to keep an eye on, since EU B2C price
 * display generally expects the consumer-inclusive figure. Everything here is
 * cents, so multiplying by a VAT rate later is a one-line change — see
 * `withVat`.
 *
 * The minimum is derived per edition type because they are different shapes:
 *   - LIMITED: a closed set of variants, so the minimum is simply the cheapest
 *     one that is actually on sale. It rises on its own as cheaper variants
 *     sell out, and disappears (null) when none are purchasable — which is the
 *     signal to show "Sold".
 *   - OPEN: a continuous range, so the minimum is the smallest printable size,
 *     unframed. Framing, glass, mounts and hanging kits are all extras a buyer
 *     adds, and every one of them is zero on an unframed print.
 */
import { getFixedPrintSize } from '@/lib/print-providers/printspace/fixedSize'
import { getPrintMinSize } from '@/lib/print-providers/printspace/sizeBounds'
import { openEditionFromConfig } from '@/lib/print-providers/printspace/fromConfig'
import { getProviderQuote } from '@/lib/print-providers/quote'
import type { ProviderId } from '@/lib/print-providers/types'
import type { WizardConfig } from '@/lib/print-providers/types'
import type { GalleryRates } from '@/lib/galleryCommission'

import { variantToWizardConfig, type VariantConfigInput } from './variantToWizardConfig'

/** Where a minimum came from — useful for copy, admin and debugging. */
export type MinimumPrice = {
  /** Artwork line in cents: artist + gallery + print base + COA/letter. */
  cents: number
  /** Print size that produces it. */
  widthCm: number
  heightCm: number
} & ({ basis: 'variant'; variantName: string } | { basis: 'smallest-print' })

/** A limited variant that a buyer can actually reserve against. */
export type LiveVariant = VariantConfigInput & {
  name: string
  /** The artist's cut. A variant without one is not purchasable. */
  priceCents: number | null
}

const DEFAULT_PROVIDER: ProviderId = 'printspace'

/**
 * Quote with NO country, which is what makes the result destination-free: the
 * provider returns the artwork line alone, with no shipping and no tax.
 */
function artworkLineCents(
  config: WizardConfig,
  artistPriceCents: number,
  galleryRate: number,
  providerId: ProviderId,
) {
  return getProviderQuote(providerId, { config, country: '', artistPriceCents, galleryRate })
    .totalCents
}

/**
 * Cheapest ON-SALE variant of a limited edition. Null when none are
 * purchasable — an edition whose variants have all sold out, or one that has
 * not gone on sale yet. Callers show "Sold" for the former.
 *
 * Pass only variants that are live (`published && blocked`); this does not
 * re-check that, because what counts as live belongs with the query that
 * loaded them (see `LIVE_VARIANT_WHERE` in ./printable).
 */
export function minimumPriceForLimited(
  liveVariants: LiveVariant[],
  galleryRate: number,
  providerId: ProviderId = DEFAULT_PROVIDER,
): MinimumPrice | null {
  let best: MinimumPrice | null = null
  for (const v of liveVariants) {
    if (v.priceCents == null) continue
    const cents = artworkLineCents(variantToWizardConfig(v), v.priceCents, galleryRate, providerId)
    if (best === null || cents < best.cents) {
      best = {
        cents,
        widthCm: v.widthCm,
        heightCm: v.heightCm,
        basis: 'variant',
        variantName: v.name,
      }
    }
  }
  return best
}

/**
 * The dearest ON-SALE variant of a limited edition, in cents (the same artwork line as
 * `minimumPriceForLimited`, so the two make an honest range: "€232–€444"). Null when none is priced.
 */
export function maximumPriceForLimited(
  liveVariants: LiveVariant[],
  galleryRate: number,
  providerId: ProviderId = DEFAULT_PROVIDER,
): number | null {
  let most: number | null = null
  for (const v of liveVariants) {
    if (v.priceCents == null) continue
    const cents = artworkLineCents(variantToWizardConfig(v), v.priceCents, galleryRate, providerId)
    if (most === null || cents > most) most = cents
  }
  return most
}

/**
 * Cheapest configuration of an OPEN edition: the smallest printable size,
 * unframed, with no border. The smallest size is fixed by the file's
 * resolution — the short edge bottoms out at MIN_SHORT_EDGE_CM and the long
 * edge follows the artwork's aspect ratio, so it is per-artwork rather than a
 * fixed 20x20 (a square print would need a square image). A work the artist
 * sells in one size (AR-198) is priced at that size.
 *
 * Null when the artwork can't be priced: no artist price, or dimensions we
 * don't know, so no printable size can be derived.
 */
export function minimumPriceForOpen(
  artwork: {
    printPriceCents: number | null
    originalWidth: number | null
    originalHeight: number | null
    /** The raw column: only the fixed size is read from it. */
    printOptions?: unknown
  },
  galleryRate: number,
  providerId: ProviderId = DEFAULT_PROVIDER,
): MinimumPrice | null {
  const { printPriceCents, originalWidth, originalHeight, printOptions } = artwork
  if (printPriceCents == null || !originalWidth || !originalHeight) return null

  const meta = { width: originalWidth, height: originalHeight }
  const min = getFixedPrintSize(printOptions, meta) ?? getPrintMinSize(meta)
  if (!min) return null

  // The ONE "From" configuration, shared with the configurator's opening state so the two prices
  // cannot drift (fromConfig.ts). Print-only zeroes the frame, glass, hanging and mount
  // supplements — every one of those is something the buyer opts into.
  const config = openEditionFromConfig(min)
  const size = config.customSize ?? min

  return {
    cents: artworkLineCents(config, printPriceCents, galleryRate, providerId),
    widthCm: size.widthCm,
    heightCm: size.heightCm,
    basis: 'smallest-print',
  }
}

/**
 * Minimum for either edition type. `liveVariants` is ignored for an open
 * edition and required for a limited one.
 */
export function minimumPriceForArtwork(
  artwork: {
    editionType: string
    printEnabled: boolean
    printPriceCents: number | null
    originalWidth: number | null
    originalHeight: number | null
    printOptions?: unknown
  },
  /** Both commissions; the work is priced with its own edition type's. */
  galleryRates: GalleryRates,
  liveVariants: LiveVariant[] = [],
  providerId: ProviderId = DEFAULT_PROVIDER,
): MinimumPrice | null {
  if (!artwork.printEnabled) return null
  return artwork.editionType === 'limited'
    ? minimumPriceForLimited(liveVariants, galleryRates.limited, providerId)
    : minimumPriceForOpen(artwork, galleryRates.open, providerId)
}

/**
 * Same figure with VAT applied, for if the display ever needs to be
 * consumer-inclusive. Kept separate so the stored/base number stays one thing
 * and the presentation choice stays another.
 */
export function withVat(cents: number, vatRate: number): number {
  return Math.round(cents * (1 + vatRate))
}
