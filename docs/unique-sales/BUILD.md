# Unique pieces: build steps

Source of truth: `PLAN.md` in this folder (exported from the Claude Doc) and the designs in `designs/2026-12/`
(a copy of https://claude.ai/artifact/LTWW8QpZpVScsSUrrU3Zg1; sample data: Ana Ferreira, Tidal Study III;
`canvas.json` gives each board's title). The older boards directly in `designs/` (November) are superseded. Branch
`feat/AR-201-unique-sales`. Build in order; each step gets a "Built" note at the end of this file.

The November build (README.md, step U1) is the starting point: its fields and tables are in the schema, the dev
database **and production** (pushed 2026-11-25; 3.16.5 reads `saleMode` on every artwork save). The app only ever wrote
`saleMode`, a copy of the print switch, so there is nothing to migrate, but a column may only be dropped once no live
version reads it.

## Decided after the plan (owner, 13 Dec)

PLAN.md is an export and still has the older wording: these win.
- The button is **Inquire to buy** (American English), and an "enquiry" is an **inquiry** everywhere people read it.
- **Above the Buy now cap (€2,000) the price isn't shown** to the public, anywhere: page, lists, APIs, search data.
- Artists can sell originals from **the same 38 countries prints ship to** (`PICKUP_COUNTRIES`).
- Shipping is planned with **DHL Express, but the service can still change**: in phase 4, keep everything that knows the
  carrier in one place, and name it nowhere a buyer or an artist reads.

## Phases (PLAN.md › Build phases)

1. **Listing** (this file, UQ1–UQ7): the piece is described, priced, approved and shown. Buyers can Inquire to buy.
   Nothing here needs the carrier, Stripe changes or the insurer.
2. Inquiry sales in admin (sale record, stages, payment links, payouts).
3. The artist's side of a sale (confirm, packing photos, reminders).
4. Shipping in admin through DHL Express's API, MyDHL API (quotes, labels, pickups, tracking). Easyship is not used: its policy refuses unique pieces (owner, 13 Dec). Waits for DHL's written approval for works of art.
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
- `lowestPriceCents`: kept for now, admin only (the floor for an Inquire to buy negotiation). To confirm.
- `commissionPctOverride Float?` + `commissionOverrideNote String?`: super admin only. Null = the general rate.
- `buyNowShown Boolean @default(true)`: the owner's switch to hide Buy now at any time (Inquire to buy stays).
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
- Artwork page (board Main): original first, status, price under the cap, **Inquire to buy** (Buy now arrives in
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
- Still open: keep or remove `lowestPriceCents`.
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
- Guide: no visible change (admin only).

### UQ3 · Pickup address (2026-12-13)
- No schema change: the columns came with UQ1.
- **Profile** has a last panel, **Pickup address for originals**, opening its own page,
  `/dashboard/profile/pickup-address` (board StudioPickupAddress). Address suggestions are the prints checkout's, through
  the same server-side proxy.
- **Who sees it** (`canSeePickupAddress`, `src/lib/gallerists/permissions.ts`): the artist on their own account and the
  super admin, who can also correct it while viewing as the artist. A gallerist viewing as the artist, the owner viewing
  as that gallerist, and any other admin get a page that says it's private. It goes through no API: one page reads it,
  one save writes it, and both ask that rule. The audit log says it changed, never what it says.
- A save is refused if the address changed since the page was opened, or if the super admin has switched to another
  artist meanwhile, so one artist's address can't land on another.
- The stored shape (`src/lib/uniqueSales/pickupAddress.ts`) has more than UQ1 lists, from the board: `company`, `email`,
  `days`, `from`, `to`, `exit` (ground_floor | elevator | stairs) and `vanCanPark`. **UQ4** reuses it for
  `shipFromAddress`, checks "address on file" with `hasPickupAddress()`, and shows a gallerist no more than that.
- Differences from the board: "Lift" is **Elevator** (American English). No "Address checked with the courier service":
  there is no courier connection yet (phase 4). The country help says why in the line itself instead of a "Why" link.
  Ground floor, Elevator and Stairs only are one choice; the van is separate. Hours are picked from a list, every half
  hour. The blue note is the studio's own white one.
- **Accepted artist countries: the 38 prints ship to** (owner, 13 Dec). One place to change: `PICKUP_COUNTRIES`
  (`src/lib/uniqueSales/parsePickupAddress.ts`).
- Tests: `e2e/pickup-address.spec.ts` (who can read it, who can save it, and that no page or API gives it to a gallerist,
  another admin or a visitor). Checked by breaking the rule on purpose: each break fails it.
- Guide: "Your studio at a glance" (new part, with its picture), "Working for your artists", and What gallerists can do
  (picture retaken). The full article stays for UQ7.

### UQ4 · Artwork editor › Sell as unique piece (2026-12-13)
- No schema change. The terms' acceptance is an audit event (`artist.unique-terms`, with the wording's version); the
  answers and their short notes share `displayCare` (`"matte"`, `"framed:Oak, natural"`, `"care:…"`).
- First panel of the artwork page, images and Objects, with its own switch: prints and the original are independent.
  While it's on, Details no longer asks for the technique and the size, and Photos & reels / Supplementary media
  move into it. The 3D editor's artwork window doesn't have it and never changes it.
- **Who does what** (checked on the server, `src/lib/uniqueSales/pieceStore.ts`; rules in `lib/gallerists/permissions.ts`):

| | Artist | Gallerist | Admin | Super admin |
| --- | --- | --- | --- | --- |
| Price, rate that applies, what the artist earns | sees | sees | sees | sees |
| Commission for this piece, internal note | — | — | — | sets |
| Ships from: the address | sets | only whether there is one | only whether there is one | sets |
| Unique-piece terms | accepts, on their own account | — | — | — |
| Send for approval | yes | yes | yes | yes |
| Once on sale: price, taking it off sale, deleting it | asks | — | yes | yes |
| Available / Sold, Show Buy now | — | — | yes | yes |

- The gallerist's cut isn't in anything the section receives.
- **Send for approval** saves, then checks the 8 steps again from the database (`pieceSteps`), and sets `uniqueReview` to
  "submitted". Switching the section off takes it back to "draft": it needs approval again.
- **Nothing is public before approval**: the section's fields are in `PRIVATE_ARTWORK_OMIT`, and an image's labeled photos
  (Front, Back…) wait too (`getPublicArtworkMedia`). Media without a label is the gallery's, public as before.
- Once on sale only The Art Room changes the price or takes the piece off sale: stricter than prints, where a gallerist
  can (PLAN.md, 12 Dec: the owner controls statuses, prices and approvals).
- Differences from the board: **Exclusivity** became the **Unique-piece terms**, with "never cheaper elsewhere" (owner,
  13 Dec: no exclusivity). 8 steps, not 9: there is no packing guide to read yet, and no invoicing details to fill in.
  Two questions the board joined (assembly, fragile) are apart, as in PLAN.md. **Hide when sold** (a proposal) isn't built.
- **For UQ5:** run `pieceSteps` again before approving (the piece can be edited while it waits), refuse while the
  commission is null, and write `uniqueReviewNote`: the section already shows it.
- **Open (owner):** the wording of the terms (`UniqueTerms.tsx`); change `TERMS_VERSION` with it.
- Tests: `e2e/unique-piece.spec.ts` (one per permission rule, then the page as each person), `e2e/unique-piece-rules.spec.ts`
  (prices, questions, steps). Each permission rule was broken on purpose: each break fails a test.
- Guide: "Your studio at a glance" (new part, with its picture), "Working for your artists", and What gallerists can do
  (picture retaken). The full article stays for UQ7.

### UQ5 · Approval (2026-12-13)
- No schema change.
- **Admin › Sales › Unique pieces** (`/admin/unique-pieces`), a new menu item after Orders with a red count of what is
  waiting. One tab so far, **To approve**, the longest waiting first; the sales' own tabs come with phase 2. Review opens
  the piece on its own page (`/admin/unique-pieces/[id]`): photos, price and split, the piece, its care, its condition,
  where it ships from, then the decision.
- **The super admin alone decides** (`canApproveOriginals`, checked on the server). Another admin reads the list and the
  piece, with no buttons and no address. Even the super admin reads only the city and country there. Gallerists, artists,
  and the owner while viewing as a gallerist are refused.
- **Approve** runs `pieceSteps` again and refuses while a step is missing or no commission applies. It also refuses if
  anything on the page changed since it was opened (`seen`): the artist can edit a piece while it waits, and only what
  was read is approved. It stores who and when, clears the note, and moves `editVersion` on, so an editor still open
  can't save its older answers over it.
- **Send back** needs a note (2,000 characters at most). `uniqueReview` becomes "changes_requested", the section shows the
  note to the artist and their gallerist, and the artwork's header says "Original · Changes requested".
- **Emails** (`src/lib/emails/originalReview.ts`) go to the artist and their gallerist, if their access is active, when a
  piece is sent back, with the note, and also when it's approved. They never name the gallerist's cut or an address. The
  page says who got one, and who didn't. A failed email never undoes the decision.
- **Nothing is public until approved**: checked on the artwork page and both APIs, while waiting and once sent back. An
  approved piece shows its labeled photos; its price and the rest wait for UQ6.
- The audit log has "Approved an original for sale" with the price, and "Sent an original back" with the note.
- **Corrected from UQ4:** an admin who isn't the super admin, not viewing as anyone, could read and change the address a
  piece ships from, through the artwork's API. `canSeePickupAddress` now takes whose address it is. Found by UQ5's test
  before anything was pushed. UQ3's page wasn't affected.
- Differences from the board: it draws the sales, not the approval, so the review page has no board (Q-UP1 in
  `docs/admin-redesign/questions.md`). "Print orders", Inquiries, and Shipping and insurance aren't in the menu yet.
- **For UQ6:** ask `isOriginalOnSale` before anything of the original shows.
- Tests: `e2e/unique-approval.spec.ts` (who decides, the note, the emails' words, what refuses an approval, what a visitor
  can read, then both pages), `e2e/unique-piece-rules.spec.ts`. Each rule was broken on purpose: each break fails a test.
- Guide: a line each in "Your studio at a glance" and "Working for your artists". The full article stays for UQ7.

### UQ6 · Public pages (2026-12-13)
- No schema change.
- **What a visitor may know of an original** is written once, `src/lib/uniqueSales/publicOriginal.ts`, and read once,
  `publicOriginals.ts`: approved pieces of published artists only; the price only while it's available, shown, and at or
  under the Buy now cap; the city and country it ships from, never more of the address. If the cap can't be read, no price
  shows. **Later phases: read an original for the public only through these.**
- **Artwork page:** a work with an approved original shows the original first (status, price or none, **Inquire to buy**),
  then "Print · reproduction" when its prints are on sale, how buying works, where it ships from and "online gallery".
  The prints' folded answers sit under **About the print**: a print can't come back for a change of mind, an original can.
  Its views are the original's own (cover, labeled photos, View in 3D), not the photos of its print. Under the two
  columns: Display and care, Condition and details, then **Real size**: the measured drawing to scale, or the piece in 3D
  in a room beside a person. Same page for a picture and an Object (`src/components/artwork/original/`), and the same in
  the 3D room's window. A work with no approved original keeps its page as it was.
- **Reserved** offers to join the waiting list; **Sold** asks about similar works, and its prints keep selling. The
  inquiry form says it's a question, not a purchase or a reservation, and the gallery's email says what it's about.
- **Originals** (`/originals`, `src/components/originalsPage/`): the Prints page's structure, sharing its banner and
  description (`ui/BannerIntro`), then Featured originals with the Artist, Medium and Available only filters: Available
  first, then Reserved, then Sold. Image and text are in **Admin › Content › Originals**; before anyone edits them the
  page reads the default in `src/lib/cms/pageDefaults.ts`.
- **How to buy** (`/how-to-buy`, `src/components/howToBuy/`), in the text pages' template with "On this page", linked from
  the footer, Originals and each original. The cap is read from the settings. **Waiting for the owner, in
  [PLACEHOLDERS]:** the countries originals are delivered to, how long an offer is valid, the delivery time, how import
  duties are paid outside the EU, how soon we reply. **Fill them in before this branch is released.**
- **Menu:** Exhibitions · Artists · Originals · Prints · About · Contact; the selected item in the brand's red, as before.
- Search engines: both pages and every approved original are in the sitemap; a piece's description says its original is for
  sale, and no search data gives its price.
- Differences from the boards: **Buy now is named nowhere** until phase 5 (no filter, no steps, no "held, not charged").
  "Many more originals can be found on each exhibition and artist page" is left out: every approved original is on the
  page. No visible count, no italic titles, no underlined links (public rules). British spellings corrected. No return
  form yet: How to buy says to write to us.
- Open, for the owner: an **Object with no 3D model has no 3D view**: should a model be required before Send for approval?
  The frame's color isn't asked, so the 3D view draws it neutral and says so. "Featured originals" shows them all: a
  hand-picked list would need a table.
- Tests: `e2e/unique-public.spec.ts`. Each rule was broken on purpose: each break fails a test.
- Guide: no visible change in the studio.
