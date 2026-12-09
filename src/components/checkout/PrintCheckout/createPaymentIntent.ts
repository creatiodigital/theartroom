'use server'

import crypto from 'node:crypto'

import {
  type ProviderId,
  type WizardConfig,
  buildAvailability,
  configShipsTo,
  findConfigRestrictionClash,
} from '@/lib/print-providers'
import { loadProviderCatalog } from '@/lib/print-providers/loadCatalog'
import { getVatRate } from '@/lib/print-providers/printspace/pricing'
import { getProviderQuote } from '@/lib/print-providers/quote'
import type { PrintRestrictions } from '@/lib/print-providers/types'
import { getGalleryCommissionRates, getPurchasesPaused } from '@/lib/settings'
import { rateForEdition } from '@/lib/galleryCommission'
import { variantToWizardConfig } from '@/lib/editions/variantToWizardConfig'
import {
  reserveNextEditionNumber,
  attachPaymentIntentToReservation,
} from '@/lib/editions/reserveEditionNumber'
import { releaseEditionNumberById } from '@/lib/editions/releaseEditionNumber'
import { captureError } from '@/lib/observability/captureError'
import { sanitizeAndValidateAddress } from '@/lib/checkout/sanitizeAndValidateAddress'
import { CHECKOUT_RATE_LIMITED, isCheckoutRateLimited } from '@/lib/checkout/checkoutRateLimit'
import prisma from '@/lib/prisma'
import { stripe } from '@/lib/stripe/client'

export type ShippingAddress = {
  fullName: string
  email: string
  phone: string
  countryCode: string
  address1: string
  address2: string
  city: string
  stateOrRegion: string
  postalCode: string
}

export type CreatePaymentIntentInput = {
  artworkSlug: string
  /** Server-resolved provider for this artwork. Client passes it back
   *  so we can dispatch quotes against the correct adapter. */
  providerId: ProviderId
  /** Provider-agnostic buyer config (the wizard's full state). For a
   *  limited edition this is ignored — the server rebuilds it from the
   *  chosen variant. */
  config: WizardConfig
  /** For a LIMITED-edition artwork: the variant the buyer picked. The
   *  server pins the config + reserves an edition number from it. Must
   *  be absent for open editions. */
  variantId?: string
  address: ShippingAddress
}

export type CreatePaymentIntentResult =
  | {
      ok: true
      clientSecret: string
      paymentIntentId: string
      totals: {
        productionCents: number
        shippingCents: number
        artistCents: number
        galleryCents: number
        customerVatCents: number
        totalCents: number
        currency: string
      }
    }
  | { ok: false; error: string }

/**
 * Hard ceiling on the buyer-facing total. Any computed total above this
 * is treated as a config-tamper signal — we'd rather reject than charge
 * an absurd amount on the customer's card while we figure out why our
 * pricing produced it. €10,000 is well above any plausible single-print
 * order (largest TPS framed prints land ≈ €1,500).
 */
const MAX_TOTAL_CENTS = 1_000_000

/** Defensive validation — confirms the wizard config is well-formed
 *  before we trust it for pricing. Guards against tampered POSTs that
 *  bypass the wizard's client-side validation. */
function validateConfigShape(config: unknown): config is WizardConfig {
  if (!config || typeof config !== 'object') return false
  const c = config as Record<string, unknown>
  if (!c.values || typeof c.values !== 'object') return false
  for (const [, v] of Object.entries(c.values as Record<string, unknown>)) {
    if (typeof v !== 'string') return false
  }
  if (c.customSize !== undefined) {
    const cs = c.customSize as Record<string, unknown>
    if (
      typeof cs.widthCm !== 'number' ||
      typeof cs.heightCm !== 'number' ||
      cs.widthCm <= 0 ||
      cs.heightCm <= 0 ||
      cs.widthCm > 500 ||
      cs.heightCm > 500
    ) {
      return false
    }
  }
  if (c.borders !== undefined) {
    const bs = c.borders as Record<string, unknown>
    for (const [, b] of Object.entries(bs)) {
      const bb = b as Record<string, unknown>
      if (typeof bb?.allCm !== 'number' || bb.allCm < 0 || bb.allCm > 50) return false
    }
  }
  return true
}

/** Whitelist `providerId` to known literals — guards the dispatch from
 *  unknown values being passed through if the abstraction grows. */
function isKnownProvider(id: unknown): id is ProviderId {
  return id === 'printspace'
}

/**
 * Server-authoritative payment setup. Quotes the order against TPS so we
 * don't trust the number the client saw, then opens a Stripe
 * PaymentIntent for the final total Stripe Tax computed.
 *
 * Metadata carries everything the post-payment webhook needs to create
 * the local PrintOrder row: the `wizardConfig` JSON blob (so we can
 * reconstruct the buyer's exact selection), the buyer's address, and
 * the per-line cents breakdown for the admin order page.
 */
export async function createPaymentIntent(
  input: CreatePaymentIntentInput,
): Promise<CreatePaymentIntentResult> {
  const { artworkSlug, providerId, config, variantId, address } = input

  // Purchases kill switch — authoritative refusal for buyers who already
  // had the payment step open when the admin paused sales. New intents
  // only; authorized payments are untouched.
  if (await getPurchasesPaused()) {
    return { ok: false, error: 'Purchases are temporarily paused — please check back soon.' }
  }

  // Per-IP throttle, before any DB / catalog / Stripe work. A limited edition
  // also counts against the stricter hold limit — see checkoutRateLimit.
  if (await isCheckoutRateLimited('payment', ...(variantId ? (['limitedHold'] as const) : []))) {
    return { ok: false, error: CHECKOUT_RATE_LIMITED }
  }

  // ── Defensive input validation ──────────────────────────────
  // These run BEFORE we hit the DB / catalog / Stripe. A malformed
  // payload is a tamper signal, not user error — we return a generic
  // message rather than exposing which check tripped.
  if (!isKnownProvider(providerId)) {
    return { ok: false, error: 'Invalid request. Please reload and try again.' }
  }
  if (!validateConfigShape(config)) {
    return { ok: false, error: 'Invalid request. Please reload and try again.' }
  }
  // Shared shipping-address tamper defense: type-checks every field,
  // sanitizes in place (control chars / zero-width Unicode / whitespace),
  // length-caps, requires the mandatory fields, and shape-checks the email.
  // The cart path runs the SAME helper via validateCart, so an
  // address-validation fix now lands in exactly one place.
  if (!sanitizeAndValidateAddress(address).ok) {
    return { ok: false, error: 'Invalid request. Please reload and try again.' }
  }

  const artwork = await prisma.artwork.findUnique({
    where: { slug: artworkSlug },
    select: {
      id: true,
      slug: true,
      title: true,
      userId: true,
      artworkType: true,
      printEnabled: true,
      printPriceCents: true,
      printOptions: true,
      originalWidth: true,
      originalHeight: true,
      editionType: true,
      user: { select: { published: true } },
      limitedVariants: {
        where: { published: true },
        select: {
          id: true,
          paperId: true,
          printTypeId: true,
          widthCm: true,
          heightCm: true,
          borderCm: true,
          priceCents: true,
        },
      },
    },
  })
  if (!artwork) {
    return { ok: false, error: 'Artwork not found.' }
  }
  // An unpublished artist's works are hidden everywhere public, so not for
  // sale either — a stale tab or a cart line must not still buy one. An Object
  // (a sculpture, docs/objects) is never a print, whatever its row says.
  if (!artwork.printEnabled || !artwork.user.published || artwork.artworkType === 'object') {
    return { ok: false, error: 'This artwork is not currently available as a print.' }
  }
  // Open editions need an artwork-level price; limited editions are priced
  // per variant (checked after the variant is resolved below).
  if (artwork.editionType !== 'limited' && !artwork.printPriceCents) {
    return { ok: false, error: 'This artwork is not currently available as a print.' }
  }

  // ── Open vs limited fork ────────────────────────────────────────
  // For a limited edition we IGNORE the client config entirely and pin
  // the canonical config from the chosen (published) variant. For an
  // open edition a supplied variantId is a tamper signal.
  const isLimited = artwork.editionType === 'limited'
  let effectiveConfig: WizardConfig = config
  let pinnedVariant: (typeof artwork.limitedVariants)[number] | null = null
  if (isLimited) {
    if (!variantId) {
      return { ok: false, error: 'Please choose a size for this limited edition.' }
    }
    pinnedVariant = artwork.limitedVariants.find((v) => v.id === variantId) ?? null
    if (!pinnedVariant) {
      return { ok: false, error: 'That edition variant is no longer available.' }
    }
    // Positive, not merely truthy: a negative price is truthy.
    if (!(pinnedVariant.priceCents && pinnedVariant.priceCents > 0)) {
      return { ok: false, error: 'That edition variant is not currently available.' }
    }
    effectiveConfig = variantToWizardConfig(pinnedVariant)
  } else if (variantId) {
    return { ok: false, error: 'Invalid request. Please reload and try again.' }
  }

  // Defend against a wizard that had stale restrictions: if the artist
  // narrowed what's allowed while the buyer was configuring, reject the
  // now-disallowed config here rather than submitting it to the
  // provider. We need the catalog to evaluate dimension visibility
  // (transitive rules), so load it first.
  const catalog = await loadProviderCatalog(providerId, {
    imageWidthPx: artwork.originalWidth ?? 1000,
    imageHeightPx: artwork.originalHeight ?? 1000,
  })

  // Reject destinations the resolved provider doesn't actually ship to.
  if (!catalog.supportedCountries.includes(address.countryCode)) {
    return {
      ok: false,
      error: "We can't ship this artwork to your destination. Please choose another country.",
    }
  }

  // Reject configs that don't ship as a coherent (config × country)
  // combination — catches stale URLs where the wizard's selection no
  // longer satisfies the provider's per-SKU shipsTo rules.
  const availability = buildAvailability(catalog)
  if (!configShipsTo(catalog, effectiveConfig, address.countryCode, availability)) {
    return {
      ok: false,
      error:
        "Your configuration can't be shipped to this destination. " +
        'Please go back and adjust your selection.',
    }
  }

  // Artist restrictions are an open-edition concept; a limited variant is
  // server-pinned so it can't clash. Only check for open editions.
  if (!isLimited) {
    const restrictions = (artwork.printOptions as PrintRestrictions | null) ?? null
    const clash = findConfigRestrictionClash(
      catalog,
      effectiveConfig,
      restrictions,
      artwork.originalWidth && artwork.originalHeight
        ? { width: artwork.originalWidth, height: artwork.originalHeight }
        : null,
    )
    if (clash) {
      return {
        ok: false,
        error:
          `The ${clash.dimensionLabel.toLowerCase()} you chose isn't available for this artwork any more. ` +
          'Please go back to the print options and pick a different one.',
      }
    }
  }

  // Limited editions use the chosen variant's price; open editions use the
  // single artwork price. Both are guaranteed non-null by the checks above.
  const artistCents = isLimited ? pinnedVariant!.priceCents! : artwork.printPriceCents!
  // The owner's commission for this edition type as it is NOW (Admin › Sales › Pricing): this is
  // the price the buyer is charged, whatever the page showed when it loaded.
  const galleryRate = rateForEdition(
    await getGalleryCommissionRates(),
    isLimited ? 'limited' : 'open',
  )

  const quote = getProviderQuote(providerId, {
    config: effectiveConfig,
    country: address.countryCode,
    artistPriceCents: artistCents,
    galleryRate,
  })

  // Provider Quote.lines layout: [{id:'artwork', amount}, {id:'shipping', amount}]
  // The 'artwork' line bundles artist + gallery + production cost
  // together; the quote's split goes into the order metadata so the admin
  // page can show the breakdown without recomputing.
  const shippingCents = quote.lines.find((l) => l.id === 'shipping')?.amountCents ?? 0
  // The quote's split: the gallery part carries the rounding to a whole euro (the price shown).
  const { galleryCents, productionCents } = quote.artworkSplit
  const preTaxCents = quote.subtotalCents
  const currency = quote.currency.toLowerCase()

  // VAT is computed from the same local rate table the address-step
  // quote uses (getVatRate in printspace/pricing.ts), so the buyer sees
  // the same number on both surfaces. Accountant input pending before
  // we model OSS thresholds, postal-aware Canary/Ceuta/Melilla, or
  // B2B reverse-charge — for now this is a flat per-country rate.
  const vatRate = getVatRate(address.countryCode)
  const customerVatCents = Math.round(preTaxCents * vatRate)
  const totalCents = preTaxCents + customerVatCents

  // Final sanity check — anything above the ceiling is treated as a
  // pricing-tamper signal and refused. Logged so we can investigate.
  if (totalCents <= 0 || totalCents > MAX_TOTAL_CENTS) {
    captureError(new Error(`Implausible total ${totalCents} cents — refused`), {
      flow: 'payment',
      stage: 'create-payment-intent',
      extra: { artworkId: artwork.id, providerId, totalCents, country: address.countryCode },
      level: 'warning',
      fingerprint: ['payment:total-out-of-range'],
    })
    return { ok: false, error: 'Could not finalize this order. Please try again or contact us.' }
  }

  // Idempotency key guards against double-submits. Client-side we already
  // disable the button while `submitting` is true; this is the server-side
  // belt-and-braces. Same (artwork, config, address, total) reuses the
  // cached PaymentIntent — proper idempotency, so accidental double-clicks
  // don't create duplicate authorizations.
  const idempotencyKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        artworkId: artwork.id,
        providerId,
        config: effectiveConfig,
        variantId: variantId ?? null,
        address,
        totalCents,
        currency,
      }),
    )
    .digest('hex')

  // Reserve an edition number for a limited order BEFORE opening the PI.
  // Stripe mints the PI id, so we reserve first then attach it. On a
  // sold-out variant we stop here; on Stripe failure (catch) we release.
  let reservedNumberId: string | null = null
  const editionMetadata: Record<string, string> = {}
  if (isLimited && pinnedVariant) {
    const reserved = await reserveNextEditionNumber({
      variantId: pinnedVariant.id,
      buyerEmail: address.email,
    })
    if (!reserved.ok) {
      if (reserved.reason === 'sold_out') {
        return { ok: false, error: 'This edition has just sold out.' }
      }
      return { ok: false, error: 'That edition variant is no longer available.' }
    }
    reservedNumberId = reserved.numberId
    editionMetadata.editionType = 'limited'
    editionMetadata.variantId = pinnedVariant.id
    editionMetadata.editionNumberId = reserved.numberId
    editionMetadata.editionNumber = String(reserved.number)
    editionMetadata.editionSize = String(reserved.editionSize)
  }

  try {
    const pi = await stripe.paymentIntents.create(
      {
        amount: totalCents,
        currency,
        automatic_payment_methods: { enabled: true },
        // Manual capture — we authorize now, capture only when the
        // provider confirms the order has been allocated for production.
        // See memory/project_payment_auth_capture.md for the full flow.
        capture_method: 'manual',
        receipt_email: address.email || undefined,
        description: `Print: ${artwork.title ?? artwork.slug}`,
        shipping: {
          name: address.fullName,
          phone: address.phone || undefined,
          address: {
            line1: address.address1,
            line2: address.address2 || undefined,
            city: address.city,
            state: address.stateOrRegion || undefined,
            postal_code: address.postalCode,
            country: address.countryCode,
          },
        },
        metadata: {
          artworkSlug: artwork.slug ?? artworkSlug,
          artworkId: artwork.id,
          artistUserId: artwork.userId,
          providerId,
          // Wizard config as a JSON blob — provider-agnostic. For a
          // limited edition this is the server-pinned variant config.
          // Stripe metadata values are strings up to 500 chars; a typical
          // WizardConfig is ~200–400 chars, so it fits comfortably.
          wizardConfig: JSON.stringify(effectiveConfig),
          countryCode: address.countryCode,
          customerEmail: address.email,
          // Per-line breakdown for the admin order page. "Production"
          // is the TPS print-base + frame + glass + mount cost.
          productionCents: String(productionCents),
          shippingCents: String(shippingCents),
          artistCents: String(artistCents),
          galleryCents: String(galleryCents),
          customerVatCents: String(customerVatCents),
          // Limited-edition fields (empty object spread for open editions).
          ...editionMetadata,
        },
      },
      { idempotencyKey },
    )

    if (!pi.client_secret) {
      if (reservedNumberId) await releaseEditionNumberById(reservedNumberId)
      return { ok: false, error: 'Payment could not be initialized. Please try again.' }
    }

    // Bind our reserved number to this PI. On an idempotent replay Stripe
    // returns the ORIGINAL pi (with the original edition number in its
    // metadata) and ignores our new params — so if the PI already carries
    // a DIFFERENT editionNumberId, release the surplus number we just
    // reserved and let the original stand.
    if (reservedNumberId) {
      const piEditionNumberId = pi.metadata?.editionNumberId
      if (piEditionNumberId && piEditionNumberId !== reservedNumberId) {
        await releaseEditionNumberById(reservedNumberId)
      } else {
        const attached = await attachPaymentIntentToReservation(reservedNumberId, pi.id)
        if (!attached) {
          // The hold advanced out from under us (should be impossible for a
          // reservation made milliseconds ago — defensive symmetry with the
          // cart flow). The row now belongs to whoever claimed it, so we
          // release nothing; just don't hand out a PI whose number we lost.
          return { ok: false, error: 'This edition has just sold out.' }
        }
      }
    }

    return {
      ok: true,
      clientSecret: pi.client_secret,
      paymentIntentId: pi.id,
      totals: {
        productionCents,
        shippingCents,
        artistCents,
        galleryCents,
        customerVatCents,
        totalCents,
        currency,
      },
    }
  } catch (err) {
    // Stripe failed after we reserved — return the number to the pool.
    if (reservedNumberId) await releaseEditionNumberById(reservedNumberId)
    console.error('[createPaymentIntent] Stripe failed:', err)
    captureError(err, {
      flow: 'payment',
      stage: 'create-payment-intent',
      extra: {
        artworkId: artwork.id,
        artistUserId: artwork.userId,
        providerId,
        country: address.countryCode,
        totalCents,
        currency,
      },
      level: 'error',
      fingerprint: ['payment:create-intent-failed'],
    })
    return {
      ok: false,
      error: 'Payment could not be initialized. Please try again.',
    }
  }
}
