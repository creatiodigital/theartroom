# Unique pieces: build steps

Source of truth: `PLAN.md` in this folder (exported from the Claude Doc) and the designs in `designs/2026-12/`
(a copy of https://claude.ai/artifact/LTWW8QpZpVScsSUrrU3Zg1; sample data: Ana Ferreira, Tidal Study III;
`canvas.json` gives each board's title). The older boards directly in `designs/` (November) are superseded. Branch
`feat/AR-201-unique-sales`. Build in order; each step gets a "Built" note at the end of this file.

The November build (README.md, step U1) is the starting point: its fields and tables are in the schema, the dev
database **and production** (pushed 2026-11-25; 3.16.5 reads `saleMode` on every artwork save). The app only ever wrote
`saleMode`, a copy of the print switch, so there is nothing to migrate, but a column may only be dropped once no live
version reads it.

## Phases (PLAN.md › Build phases)

1. **Listing** (this file, UQ1–UQ7): the piece is described, priced, approved and shown. Buyers can Enquire to buy.
   Nothing here needs Easyship, Stripe changes or the insurer.
2. Enquiry sales in admin (sale record, stages, payment links, payouts).
3. The artist's side of a sale (confirm, packing photos, reminders).
4. Easyship in admin (quotes, labels, pickups, tracking).
5. Buy now (the one-piece checkout under the cap: quote, hold, confirm, capture; card and PayPal).
6. Returns and claims; buyer emails and the private order page.

## Phase 1 · Listing

### UQ1 · Data (one schema change: needs the owner's OK before it runs, as every migration)

`Artwork`
- `uniqueEnabled Boolean @default(false)`: "Sell as unique piece". Independent of `printEnabled`: both can be on
  (owner 2026-12-12). Replaces `saleMode`, which is removed with `src/lib/artwork/saleMode.ts` (its column, and
  `suggestedPriceCents`', are dropped after the release: see Built, UQ1).
- `priceCents Int?`: the piece's price, what buyers pay (agreed by the artist and their gallerist, approved by the
  owner; the same price as anywhere else). Replaces `suggestedPriceCents`. Public when under the cap.
- `lowestPriceCents`: kept for now, admin only (the floor for an Enquire to buy negotiation). To confirm.
- `commissionPctOverride Float?` + `commissionOverrideNote String?`: super admin only. Null = the general rate.
- `buyNowShown Boolean @default(true)`: the owner's switch to hide Buy now at any time (Enquire to buy stays).
- `uniqueReview String @default("draft")`: draft | submitted | changes_requested | approved, with
  `uniqueReviewNote String?`, `uniqueSubmittedAt`, `uniqueApprovedAt`, `uniqueApprovedById`.
- The piece: `packingType String?` (flat_parcel | box | crate), `displayCare String[]` (chip ids: ready_to_hang,
  needs_pedestal, indoor_only, no_direct_sun, …), `conditionNote String?`. Size and weight: the existing
  `heightCm/widthCm/depthCm/weightKg` and `framed*Cm` become the one set of size fields for every type.
- `shipFromAddress Json?`: a different address for this piece. Null = the artist's pickup address.
- Kept from U1: `originalStatus`, `reservedUntil`, `hideWhenSold`, `soldElsewhereAt`, `soldElsewherePriceCents`.

`User`
- `pickupAddress Json?` ({ contactName, line1, line2?, city, postalCode, region?, country, phone, accessNotes? }) and
  `pickupAddressUpdatedAt`. Private: only the owner and the courier; never gallerists, never the public.
- `galleristOriginalsCutPct Float?` (+ changed at / by): the gallerist's cut on originals, separate from
  `galleristCutPct` on prints (owner 2026-12-13).

`SiteSettings`
- `originalsCommissionPct Float?`: the general commission on originals, a percentage OF the price (taken out of it,
  not added on top as for prints; owner 2026-12-13). No default: the owner sets it in the dashboard (UQ2), never in
  code. Null = not set yet, and no original can be approved until it is.
- `originalsBuyNowCapCents Int @default(200000)`: the €2,000 cap.

`UniqueSale` is left for phase 2 (it will freeze the rate used, its source and the gallerist's cut).

Private fields join `PRIVATE_ARTWORK_OMIT`: `lowestPriceCents`, `commissionPctOverride`, `commissionOverrideNote`,
`shipFromAddress`; `pickupAddress` is omitted from every user query unless named.

### UQ2 · Settings
- Admin › Sales › Pricing: an **Originals** block: general commission (% of the price) and the Buy now cap.
- Admin › Gallerists: the originals cut per managed artist, beside the prints cut.

### UQ3 · Artist profile › Pickup address (board StudioPickupAddress)

### UQ4 · Artwork editor › Sell as unique piece (board StudioSellUnique)
Same page, no tab. Switch, checklist, status, **Artwork price** with the read-only split (rate that applies, what the
artist earns; seen by the artist, their gallerist and the owner), the super-admin override block, the piece, display
and care, photos by view (ArtworkMedia roles), condition, ships from, Send for approval. Price-lock rules
(docs/price-lock) apply once on sale.

### UQ5 · Approval
Admin › Sales › Unique pieces gets a **To approve** tab: approve, or send back with a note (the artist and gallerist
see it in the section).

### UQ6 · Public pages
- Artwork page (board Main): original first, status, price under the cap, **Enquire to buy** (Buy now arrives in
  phase 5), print block below when prints are on, real-size drawing, display and care, condition.
- Menu: Exhibitions · Artists · Originals · Prints · About · Contact (selected item in red, no underline).
- Originals page (board CollectOriginals) and How to buy page (board HowToBuy).

### UQ7 · Guide
Articles for the section, the pickup address and approval (CLAUDE.md, "Keep the guide current").

## Built

### UQ1 · Data (2026-12-13)
- Schema as above, columns only added; pushed to the dev database (shared with staging). **Production needs the same
  push before this branch is released.**
- `saleMode` and `suggestedPriceCents` are gone from the code and the Prisma client (`@ignore`), but their columns stay:
  production and staging still read them. **After the release is live, delete those two schema lines and push again.**
  `scripts/backfill-sale-mode.ts` is deleted too: the backfill production still owed is no longer needed.
- Private by default: `PRIVATE_ARTWORK_OMIT` also has `priceCents` and `uniqueReviewNote`, so a draft price or a review
  note can't reach a public page. UQ6 names `priceCents` only for an approved piece at or under the cap.
  `PRIVATE_USER_OMIT` (`src/lib/userFields.ts`) holds `pickupAddress`. Test: `e2e/unique-private-prices.spec.ts`.
- Added for UQ2: `GalleristCutChange.kind` ("prints" | "originals"). In UQ2, the cut history must read by `kind`, and a
  change of gallerist must reset `galleristOriginalsCutPct` as it resets `galleristCutPct` (`cutHistory.ts`).
- Still open: whether a price above the cap is shown (needed for UQ6); keep or remove `lowestPriceCents`.
- Guide: no visible change.

### UQ2 · Settings (2026-12-13)
- No schema change: the columns came with UQ1.
- **Admin › Sales › Pricing**: an **Originals** card under the prints' one (now titled Prints): General commission and
  Buy now cap, one Save that asks first, a live example on a €1,000 piece. A note at the top of the page says prints add
  the commission on top of the artist's price and originals take it out of the piece's price. The commission is empty
  until the owner sets it ("Not set yet") and, once set, can change but not go back to empty. The cap is whole euros,
  under €10,000 (identity checks start there). Code: `src/lib/uniqueSales/`; read both with `getOriginalsPricing()`
  (`src/lib/settings.ts`), split a price with `originalsSplit()`. **UQ5 must refuse an approval while `commissionPct` is
  null:** the card already says so.
- **Admin › Gallerists**, the list and the gallerist's page: an **Originals cut** beside the **Prints cut** (the old
  "Gallerist cut"), edited the same way, with its own history (`GalleristCutChange.kind`) and audit line. A change of
  gallerist resets both. The gallerist's cut switch covers both. The money columns still count prints only: originals
  join in phase 2, with `UniqueSale`.
- **Only the super admin** changes the commission, the cap and the originals cuts; the server checks it, not just the
  page. Another admin reads them; a gallerist, or the owner viewing as one, is refused. The prints' commission and cuts
  stay open to every admin, as before.
- Tests: `e2e/originals-pricing.spec.ts`, `e2e/gallerist-originals-cut.spec.ts`.
- Open for UQ6: the button is called "Enquire to buy", but the site is in American English, where it's "Inquire".
- Guide: no visible change (admin only).
