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
- **Above the Buy original cap (€2,000) the price isn't shown** to the public, anywhere: page, lists, APIs, search data.
- Artists can sell originals from **the same 38 countries prints ship to** (`PICKUP_COUNTRIES`).
- Shipping is planned with **DHL Express, but the service can still change**: in phase 4, keep everything that knows the
  carrier in one place, and name it nowhere a buyer or an artist reads.
- **"No physical space, works can't be seen in person" isn't repeated to buyers** (owner, 2026-12-14: "it has a negative
  connotation"). PLAN.md asks for it on every page: no longer. Contact says where the gallery is ("Online exhibitions
  only"), and How to buy says, as a good thing, that The Art Room sells online and shows every detail. Nowhere else: not
  on Originals, an artwork's page, the inquiry form, nor in later phases' checkout and emails.
- **The banners of Originals and Prints are shown whole, in their own proportions** (owner, 2026-12-14), on the page and
  in the preview in Admin › Content: full width of their column, top level with the text. This replaces 3:2 in
  `docs/public-redesign/prints.md` and "as tall as the copy" (2026-11-12).
- **The button is Buy original, not Buy now** (owner, 2026-12-14), everywhere people read it, the admin's cap included.
  This file and the boards say Buy now where they're older; in the code and the database it stays `buyNow…`.
- **A work sold both ways gets two pages, one for the original and one for its print, each with a link to the other**
  (owner, 2026-12-14: "we should NOT mix them to the buyers' eyes"). This replaces "one page per artwork, with both
  buttons" (12 Dec). Built the same day, see "Two pages, and the cards' buttons". Still open: whether cards in the other
  grids (exhibitions, artists) get an original's button beside **Order print**.
- **Originals aren't shown in 3D** (owner, 2026-12-14: "Artist's real photos will suffice"). An Object's own uploaded
  model still is. This replaces "every piece has a 3D view" (13 Dec).
- **A work sold only as an original is never rendered as a print** (owner, 2026-12-14): not in Admin › Print
  presentations, its count or any grid, even if it had a render from before. Its own image shows.
- **Height, width, depth and weight are mandatory**, on paper too, and **there is one size, with the frame if there is
  one** (owner, 2026-12-14). The framed size is gone from the form, the API and the pages. `framedHeightCm`,
  `framedWidthCm` and `framedDepthCm` are unused, but the version live today still reads them: drop them only once the
  release without them is live, with `saleMode` and `suggestedPriceCents`.

## Originals and prints are separate purchases (owner, 2026-12-14)
The cart holds prints only; an original never goes in it, and Buy now opens its own checkout (phase 5). Tell buyers:
under Buy now on the artwork page ("Bought on its own: originals don't go in the cart"), the cart's title ("Your
prints"), Buy now step 1 when the cart holds prints, and the on-hold page ("You still have 1 print in your cart" + Check
out your print, name and address filled in from the original's order). Boards: Main, BuyNow1Piece, BuyNow4OnHold.

## Phases (PLAN.md › Build phases)

1. **Listing** (this file, UQ1–UQ7): the piece is described, priced, approved and shown. Buyers can Inquire to buy.
   Nothing here needs the carrier, Stripe changes or the insurer.
2. Inquiry sales in admin (sale record, stages, payment links, payouts).
3. The artist's side of a sale (confirm, packing photos, reminders), with the launch switch and the inquiry's delivery
   details (UQ15–UQ23).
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

## Phase 2 · Sales in admin (written 2026-12-14, before building)

Boards: AdminUniqueSales, AdminSaleRecord. Every admin reads the sales; only the super admin starts one, changes it or
sees whether the piece has its own commission. The private rules of phase 1 hold in every step: the pickup address shows
only as "on file" with its city, and the gallerist's cut never reaches an artist.

### UQ9 · Data (one schema change: needs the owner's OK before it runs)
- `UniqueSale` reshaped from November's table (empty, and read by no released code). Frozen in it: the price, the
  commission rate and where it came from (general or the piece's own), the artist's and the gallery's share, the
  insurance rate and premium (a gallery cost), and a copy of the piece: title, artist, sizes, weight, condition note and
  its condition photos, as files of the sale's own, so a later edit of the artwork can't change them.
- **When it freezes:** price, commission, shares and insurance when the sale starts, because the offer is made on them.
  The gallerist and their cut when the buyer pays, as on prints (PLAN.md › Gallerist cut); until then the record shows it
  as an estimate.
- References run UP-0001, UP-0002…, never reused. One open sale per piece: starting it takes the piece from Available to
  Reserved in the same step, so two sales can't hold it.
- Settings, super admin only, every change logged: the **insurance rate** on originals and the gallery's **bank details**
  for transfers (account name, IBAN, BIC). Never in code or copy. Without bank details no transfer offer can be made.
- `/api/inquire` also stores the inquiry (today it only emails it).

### UQ10 · Admin › Sales › Unique pieces: the list
- Tabs with counts: To approve · All open · On hold · Awaiting payment · Packing · Shipped · Return window · Artist to
  pay · Returns · Released · Done. On hold fills in phase 5, Returns in phase 6. Paid and Ready for pickup have no tab
  on the board: both count under Packing, each with its own status pill.
- Return window and Artist to pay are read from the dates, so a sale moves by itself when its window closes.
- The callout says what to do next; search by reference, buyer, artist or artwork; rows as on the board, cards on a phone.
- **Inquiries** in the Sales menu with its count: who asked, about what, when, handled or not, and **Start a sale**.

### UQ11 · The sale record
- **Start a sale** from an inquiry (buyer and piece filled in) or by hand. Only for an approved, available piece.
- Stages: Awaiting payment → Paid → Packing → Ready for pickup → Shipped → Delivered → Return window → Artist paid; off
  the line: Released, from Awaiting payment only. Each change is confirmed and logged with who and when.
- What a stage needs: **Ready for pickup**, the Secursus reference (the four sets of packing photos join it in phase 3);
  **Shipped**, a tracking number and the buyer's invoice; **Artist paid**, the window closed and the artist's invoice.
- Deliveries without the courier (PLAN.md › The manual option): the buyer collects, the artist delivers or ships. No
  insurance and no tracking number; who carries the risk is written on the record before payment.
- Money panel as on the board. VAT reads [TO CONFIRM] and is in no total until the gestor settles it.
- Buyer, artist and piece panels; documents as private files (buyer's invoice, artist's invoice, others), opened through
  the admin only; notes in the timeline.

### UQ12 · Payment for Inquire to buy
- **Bank transfer**: the details to send, with the amount and the sale reference, and how long the offer stands. **Mark
  as paid** by hand.
- **Stripe payment link**: made from the record for this sale and amount, good for one payment, closed when the sale is
  released. Marked Paid by the webhook, on `payment_intent.succeeded`, which Stripe already sends us for prints: once even
  if Stripe repeats the message, and never as a print order.
- Paid → the piece is Sold. Released → it is Available again.
- An offer lasts 5 days (PLAN.md rev 205; the admin can move its last day). Unpaid, it's released by itself: the daily job
  does it the morning after.

### UQ13 · Payouts
- The artist's share is payable from the later of two moments: the return window closes, and their invoice is uploaded.
  Then it shows on the Payouts page with the prints, paid by Stripe or marked paid by hand, once only.
- The gallerist's cut joins their statement of that same month (owner, 2026-12-14; PLAN.md had it after the artist is
  paid). Their Sales page shows the split of an original and never the buyer.
- The artist's own page for the sale (confirm, pack, what they earn) comes with phase 3: until then The Art Room writes to
  them. Nothing they can open says anything about a gallerist's cut.

### UQ14 · Guide, notes and checks
- A test for every rule above, and one that no address, commission override or gallerist's cut reaches someone it
  shouldn't, in pages and in API answers.
- Guide: what happens after an original sells, when the artist is paid, the invoice they send. Built notes here, in
  `docs/admin-redesign/pages.md` and `components.md`; open points in `questions.md`.

## Phase 3 · The artist's side of a sale (written 2026-12-15, before building)

Read PLAN.md › Order lifecycle, Artists, Launch and automation, and Inquire to buy. Phase 2's rules hold: the pickup address
reaches only the artist and the super admin, the buyer's details never reach an artist or a gallerist, and the
gallerist's cut never reaches an artist, in pages, API answers, emails and PDFs.

### UQ15 · Data (one schema change with the switch and the inquiry's fields: shown to the owner 2026-12-15, dev only after their OK)
- `Inquiry`: `deliveryCountry`, `deliveryCity` (required on an original's inquiry), `company`, `vatNumber`, `neededBy`
  (optional). Nullable: older inquiries and general questions have none.
- `SiteSettings.originalsOnSale Boolean @default(false)`: the launch switch.
- `UniqueSale`: `artistAskedAt`, `artistAnswerBy`, `artistRemindedAt`, `artistAnswer` (available | not_available |
  no_answer), `artistAnsweredAt`, `pickupDate`, `packingChecked String[]`, `packingPhotos Json`, `packedAt`. A new
  status, `awaiting_artist`, needs no column.
- Production gets it with the release, with phases 1 and 2.

### UQ16 · The switch: Originals on sale (default off)
- Sales › Pricing › Selling an original: **Originals on sale**, off or on, the super admin's, asked first, logged
  (`pricing.originals`). Another admin reads it.
- Off, a visitor sees no original anywhere: no Originals menu item, no Originals page or original's page (404), no price,
  no Buy original or Inquire to buy, nothing in the sitemap, the search data or any public API, no How to buy page or
  link. A print of the same work is shown as before. An inquiry about an original is refused by the server.
- Off, artists, gallerists and admins work as today: describe, send for approval, approve. Admin › Unique pieces says
  "Originals are off for buyers" with a link to the switch.
- One function answers "on sale?" for every public read (`originalsOnSale()`), so nothing can forget it.

### UQ17 · The inquiry's delivery details
- An original's inquiry form asks for the delivery country (every country, a list) and the city or postcode, both
  required; then, marked optional, company, VAT number and "Needed by" (a date). A general question doesn't ask them.
- Kept with the inquiry, shown in Admin › Inquiries with a line on the route: covered by our insurer or not, and why
  (`insurer.ts`: where it ships from, international-only countries). The carrier's part waits for phase 4.
- **Start a sale** from the inquiry fills in the buyer's country and city.

### UQ18 · Asking the artist: Confirm or Not available
- Every sale now starts at a new first stage, **Artist confirms** (`awaiting_artist`), before Awaiting payment (an
  inquiry's sale; Buy now's On hold asks the same in phase 5). The piece is Reserved from that moment.
- The artist gets an email: the piece, what they receive, a deadline (48 hours), and two buttons, **Yes, it's
  available** and **No, it's not available**. They are signed links (no login): they name the sale and the moment it
  was asked, so a link from an earlier ask doesn't work, and they stop at the deadline or once answered. The page
  they open asks, on Yes, the day it will be packed and ready for pickup (from tomorrow on). It never shows the
  pickup address, the buyer or a gallerist's cut. The same answer is in their studio, signed in.
- Yes: the sale moves to Awaiting payment, the offer's 5 days start then, and the admin gets an email to send it.
  No: the sale is released and the piece is set to Unavailable (the artist sets it back when it is).
- One reminder 24 hours after asking, if there is no answer. No answer at the deadline: the sale is released by
  itself, the piece set to Unavailable, and the admin alerted. An hourly job does both (`/api/cron/unique-sales`).
- The super admin can ask again from the record (a new ask, new links, new deadline) while the sale waits for the
  artist, and sees the answer, when it came and who gave it in the timeline.
- A gallerist viewing as their artist can answer for them (logged as theirs), never seeing the pickup address.

### UQ19 · Packing: the date, the checklist, the photos
- Once paid, the artist's sale page has the packing: the pickup date they gave (changeable until Ready for pickup),
  a checklist by packing type (`packingChecklist.ts`, from PLAN.md › The packing guide and Secursus's rules), and
  photos in two steps, **The work** (front and back at least, before it's wrapped) then **The packed parcel** (inside
  before closing, and closed). At least 2 in each, at most 8. They lose where they were taken, like every photo.
- Every checklist ends with "No logo or the word 'art' on the box" and "Certificate signed and thank-you letter
  inside".
- A piece whose packing our insurer approved (UQ8) shows the approved description and photos above the checklist, and
  its first item is "Packed exactly as in the approved packing".
- **It's packed** is on once both photo steps and every item are done: it stamps `packedAt`. Ready for pickup now
  also needs `packedAt`; the super admin looks at the photos on the record (beside the approved packing, for a fragile
  piece) before moving it on.

### UQ20 · Certificate of authenticity and thank-you letter
- Two PDFs made by the server (`@react-pdf/renderer`, as the invoices), stored with the sale's documents when it is
  paid, and attached to the artist's "Sold" email. The artist downloads them again on their sale page; the admin on
  the record.
- Certificate: the logo (the real SVG), the artwork's image, title, artist, year, materials, size in cm (H × W × D),
  "Unique work", the sale's reference and date, and a line for the artist's signature. No price, no buyer.
- Letter: from The Art Room to the buyer, about the work and the artist, signed by the gallery. It greets the buyer by
  first name only (see open points). Words to be approved by the owner.

### UQ21 · The artist's Sales page, and the gallerist's
- Studio › Sales gets **Originals** above the prints: each sale with its stage in the artist's words (Confirm by…,
  Awaiting payment, Pack by…, Ready for pickup, On its way, Delivered, Paid), what they receive, and what to do next.
  Each opens a page: answer, pickup date, packing, the two PDFs, and when they are paid. Never the buyer, their
  country or a gallerist's cut.
- The gallerist's Sales page already shows the split of their artists' originals; it gets the same stages and the
  artist's next task with its deadline, and their cut. Never the buyer or the pickup address.

### UQ22 · The emails of each stage
- To the artist, and a copy to their gallerist (who sees their cut, never the buyer): asked to confirm; the reminder;
  confirmed; not available; released for no answer; released by the gallery; sold (pack by the date, both PDFs
  attached, the checklist); ready for pickup (the courier comes on…); on its way; delivered (the return window ends
  on…); paid.
- Also to the gallery: the artist confirmed (send the offer), said not available, didn't answer.
- No buyer email here: phase 6. Emails never carry a file address (the PDFs travel as attachments).

### UQ23 · Guide, notes and checks
- Tests for every rule above, and that no address, buyer detail or gallerist's cut reaches an artist (pages, API
  answers, emails, PDFs), nor any original a visitor while the switch is off.
- Guide: "Selling an original" gets what happens when it sells (answer within 48 hours, pack, photos, PDFs, paid);
  "Working for your artists" what a gallerist sees and can do. Built notes here and in `docs/admin-redesign`.

### Open points for the owner (phase 3)
- ~~The letter greets the buyer by first name only~~ (approved 2026-12-15). It takes the first word of the name the
  sale has: "Mary Ann Smith" gets "Dear Mary". Correct the buyer's name on the record before payment if that's wrong.
- ~~A piece the artist said is not available, or didn't answer for, becomes Unavailable~~ (approved 2026-12-15).
- The certificate's verification code (PLAN.md, Proposal) is left for later.
- A gallerist whose cut is off has no Sales page (docs/gallerist-cut: no sales elements at all), so she has no way to an
  original's sale to answer or pack for her artist; her emails' button opens her artists instead. Show her the
  originals in progress anyway, without money, or leave it to the artist?
- An artist who ships with their own service is asked by email to send us the tracking number; their page has no field
  for it. Add one?

## Insurance: Secursus (owner, 2026-12-14). Read PLAN.md › Insurance first

Originals are insured parcel by parcel with Secursus (Figural, underwritten by Generali IARD), 1% of the insured value,
bought by the owner on secursus.com (no API at first). Its rules reach into every phase:

**Phase 1 follow-up (UQ8, before release)**
- **Where the artist ships from.** Secursus covers departures from the US, Europe and the UK (domestic and international);
  from Canada, Japan, South Korea, Switzerland, Singapore, Australia, Hong Kong, Norway, New Zealand and Israel for
  international shipments only; nowhere else. A pickup address (or the piece's own ships-from address) in an uncovered
  country: the piece can only be Inquire to buy, and the section says so plainly. International-only: never Buy now to a
  buyer in the same country. One list in code, owner-editable later, never in copy.
- **Fragile pieces: the insurer approves the packing at listing.** Sculptures and works with glass, ceramic, porcelain,
  mirror or other fragile parts (a framed work under glass included) need Secursus's written approval of the packaging
  before shipping. So it is obtained before the owner approves the piece: the artist describes the packing and adds photos,
  the owner sends them to Secursus and uploads their written approval; a new checklist step, required for those pieces
  only. Never after a sale, so no buyer waits for it.
- **Condition at listing.** Damage that existed before shipping isn't covered: the condition note and photos are required
  at Send for approval, and kept with the sale.
- **How to buy** (and later the order emails): signature on delivery, never left with a neighbor, in a mailbox, parcel
  shop or locker; any visible damage written on the courier's slip before signing; damage reported within 48 hours with
  the unpacking video.

**Later phases**
- The Art Room is the seller on the invoice and the shipper on every label, the artist's studio the pickup address.
- The gallery pays the 1% from its commission (owner, 2026-12-14): buyers see no insurance charge, only "Insured for its full
  value, door to door: included"; the sale record shows it as a gallery cost ("Gallery keeps").
- Every sale needs the gallery's invoice (exact sale price, dated within two months of pickup) before it ships.
- No pickup until the Secursus reference is on the sale record; signature on delivery on every booking; no branding or
  "art" on the box; photos of the work and of the packed parcel before every pickup.
- Damage: documents to Secursus within 3 days of delivery, the claim within 14 days of pickup: the admin alerts in time.
- Returns after delivery need Secursus's prior exception, return by return (Secursus, 2026-12-14): when a buyer announces
  a return, the sale record shows a task "Ask Secursus for the return exception"; the return label can't be issued until
  the owner ticks it with Secursus's answer attached.
- Damage found after signing is covered if the buyer reports it within 48 hours with photos and **keeps the packaging**:
  How to buy, the delivery email and the damage form all say "keep all the packaging until we tell you".
- Serious damage is paid as a professional restoration on a quote Secursus approves first (an irreparable piece at its
  insured value, to confirm); minor marks aren't covered. The claim flow on the sale record follows that: quote, approval,
  restoration or refund.
- Secursus pays within 30 days of a complete file (the carrier's answer included), minus what the carrier pays.
- Secursus won't cover domestic shipments in the ten international-only countries, nor departures from Latin America:
  `insurer.ts` stays as it is.

## Built

### Phase 1 summary (2026-12-13)
An artist, or their gallerist for them, describes and prices an original beside its prints; The Art Room approves it or
sends it back; it shows on the public pages, where buyers **Inquire to buy**. No online payment, courier or insurer yet:
each sale is agreed by email until phase 2.

| Step | What it added | Where |
| --- | --- | --- |
| UQ1 | The data, private by default | `prisma/schema.prisma` |
| UQ2 | Commission on originals, Buy now cap, gallerists' originals cut | Admin › Sales › Pricing, Admin › Gallerists |
| UQ3 | The artist's private pickup address | Studio › Profile |
| UQ4 | **Sell as unique piece**: 8 steps, then Send for approval | Studio › Artworks, an artwork |
| UQ5 | Approve, or send back with a note; both emailed | Admin › Sales › Unique pieces |
| UQ6 | The original on its artwork page, **Originals**, **How to buy**, the new menu | Public |
| UQ7 | The guide's **Selling an original** | Studio and gallerist › Guide |
| 14 Dec | **Available for sale**, the artist's switch; the price locked while a piece is being bought | Studio › Artworks, an artwork |
| UQ8 | What the insurer asks: where it ships from, the condition in writing, delivery, and the packing of fragile pieces | Studio › Artworks, an artwork; How to buy; Sales › Unique pieces, one piece |

**The rules that must hold in every later phase**
- A pickup address reaches the artist, the super admin and, later, the courier. Never a gallerist, another admin or a
  visitor: buyers get the city and country (`canSeePickupAddress`).
- The commission for one piece is the super admin's alone: not shown, sent to or accepted from anyone else.
- The gallerist's cut is never shown to artists.
- Nothing of an original is public before approval, and no price above the cap ever is (`publicOriginal.ts`).
- The commission on originals comes out of the price; on prints it's added on top. It's a setting, never in code or copy.
- A piece that isn't available can't be bought, anywhere, whatever page a buyer left open. **Not available** is its
  artist's to set; **Reserved** comes with an order.
- Nobody changes the price while a piece is Reserved or Sold, The Art Room included (`priceLockReason`).
- Nothing is bought at once from where the insurer doesn't cover it (`src/lib/uniqueSales/insurer.ts`, its one list).

**Before the release**
1. Push the schema to **production** (UQ1: columns only added). The app needs them.
2. Owner: set the commission on originals in Admin › Sales › Pricing. Until then nothing can be approved.
3. Owner: fill in the five [PLACEHOLDERS] of How to buy (UQ6), and OK the unique-piece terms (UQ4).
4. Owner: image and text of Originals, in Admin › Content › Originals (optional: it has a default).
5. **Buy now is named but not built.** Originals, How to buy and the artist's editor tell people that pieces showing
   their price can be bought online (owner, 2026-12-14), and the button comes in phase 5. Either release once it's
   there, or take those words out for the release. Open, for the owner.

**After the release is live:** delete the `saleMode` and `suggestedPriceCents` lines of the schema and push again (UQ1).

**Open, for the owner**
- Keep or remove `lowestPriceCents` (UQ1).
- Does an approval send an email too, or only a piece sent back? Today both do (UQ5).
- Must an Object have a 3D model before Send for approval? (UQ6)
- "Featured originals": all of them, as now, or hand-picked? (UQ6, needs a table)
- **How selling works** says everything on it is part of the artist's agreement. It now includes the commission taken out
  of an original's price and "paid about one month after it sells" (UQ7).

**For phase 5, the buyer's country** (UQ8): from a country the insurer covers for shipments abroad only, the price shows
and a buyer in that same country must not be able to buy at once. The pages don't know the buyer, so checkout asks
`canBuyAtOnce({ from, to })` (`insurer.ts`, built and tested) as soon as the delivery country is chosen, and again on the
server before the card is authorized. Refused, it offers Inquire to buy.

**For phase 5 (Buy now):** the words are ready on Originals, How to buy (its own steps still to add), Admin › Pricing, the
review page and the editor's price box. The artwork page's own "How buying this original works" isn't: it describes
Inquire to buy, the only button there today (UQ6).

**A piece already at someone's checkout** (owner, 2026-12-14: "we need to be careful with this"). Originals never go in
the cart and nothing is reserved until a card is authorized (PLAN.md), so a buyer can be looking at a piece that sold, was
switched off or changed price meanwhile. Nobody may think they can still buy it, or pay a price they didn't see:
1. **Nothing is remembered.** Availability and price are read live when checkout opens, at each step, when the buyer comes
   back to the tab, and on the server right before the card is authorized. `publicPriceCents` answers both: null, it can't
   be bought.
2. **Not available any more:** checkout says "Sold out", with no way to go on. The card isn't touched.
3. **The price changed, up or down:** the old and the new one are shown, with the new total, and the buyer accepts it
   before paying. The server compares what they accepted with the live price and refuses if they differ.
4. **Two buyers at once:** the first card authorized reserves the piece, in one step that only succeeds while it's
   available at that price. The other is told before their card is authorized.
5. **From the hold to the end of the sale:** the piece is Reserved, then Sold. Its price is locked (already built) and the
   order keeps its own price and commission. Its status then moves only with the order, not by hand: today the admin's
   menu can still take a piece out of Reserved. Reserving also moves `editVersion` on, so an editor left open can't save
   over it.
6. **Sold elsewhere while a card is on hold:** the artist's switch is gone by then. They tell The Art Room, which releases
   the hold; the buyer is never charged.
7. A test for each, with the piece changed while a checkout is open.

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
| Available / Not available (since 2026-12-14) | yes | yes | yes | yes |
| Sold, Show Buy now | — | — | yes | yes |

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
  then "Print · reproduction" when its prints are on sale, how buying works and where it ships from.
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
- Differences from the boards: no Buy now button, filter or steps until phase 5. Since 2026-12-14 (owner) the texts of
  Originals and How to buy do name it, as the boards do.
  "Many more originals can be found on each exhibition and artist page" is left out: every approved original is on the
  page. No visible count, no italic titles, no underlined links (public rules). British spellings corrected. No return
  form yet: How to buy says to write to us.
- Open, for the owner: "Featured originals" shows them all: a hand-picked list would need a table.
- Tests: `e2e/unique-public.spec.ts`. Each rule was broken on purpose: each break fails a test.
- Guide: no visible change in the studio.

### UQ7 · Guide (2026-12-13)
- No schema change.
- **Selling an original** (`src/content/guide/selling-an-original.mdx`), in Getting started, for artists and gallerists:
  the pickup address, Sell as unique piece and the terms, the price, photos and description, Send for approval, then
  approved or sent back with a note. Gallerists also read what only their artist can do.
- **How the commission works** is in its price step, side by side: taken out of the price for originals, added on top for
  prints. No percentage in the words or the pictures: it's a setting. The gallerist's cut and the commission for one
  piece aren't mentioned: artists read this page.
- Pictures: four new ones and one retaken, by `pnpm guide:shots`. Details in `docs/artist-guide/README.md`, Built notes.
- "Your studio at a glance", "Working for your artists" and "How The Art Room works" point to it. `guide:check`: every
  article current.
- Corrected on the way:
  - Studio › **How selling works** said originals are sold "by inquiry, agreed with you one by one". It now says how they
    are priced, approved and paid, as PLAN.md asks.
  - "Agree the price" was British: "agree on the price", on the artwork page and in Originals' default text.
- Full e2e suite (2026-12-13): 1,300 passed, 7 failed. Four fixed and passing:
  - **The artwork editor could reset a form someone had started on**, when an older load answered late (a deleted
    variant's test caught it; on a dev server it happens on every visit). Only the latest load fills the form now.
  - Two inquiry tests found the newsletter's Email in the footer (since #431), and one read "for sale" in What
    gallerists can do as the gallerist's sales. The tests were wrong, not the pages.
- The three specs that upload to the file storage (`gallerist-originals`, `gallerist-production`,
  `upload-diagnostics-probe`) couldn't reach it that evening: passed on 2026-12-14.

### Two pages, and the cards' buttons (owner, 2026-12-14)
- No schema change. It replaces parts of UQ6 above: the print under the original, "About the print" and the 3D views.
- **Originals cards** have one button, level with the title, as Order print on Prints: **Buy original** (a price is
  shown), **Inquire** (none is, or it's reserved or not available) or **Sold out**. It opens the piece's page. Nothing on
  the card speaks of its print. One component for both pages: `CardButton` in `ui/OrderPrintButton`.
- **Sold both ways:** the print keeps `/artworks/<slug>` (shared and indexed) with a link, **See the original**; the
  original is at `/artworks/<slug>/original` with a button, **Buy print**, while one can be ordered. A sold-out edition
  keeps its page. **Sold one way:** one page, at `/artworks/<slug>`, and `/original` leads there, so shared links keep
  working. Link to an original only through `originalPath` (`publicOriginal.ts`).
- The 3D room's window shows the original, with Buy print leading to the print's page.
- Search: each page has its own address, title and description, and both are in the sitemap.
- **On the original's page the button is still Inquire to buy, also for a piece whose card says Buy original**: there is
  nothing to pay with until phase 5. Not to be released like this.
- No 3D for originals: the tile among the photos and "In 3D, real size" are gone; the measured drawing stays.
- The editor's Print sales text names the real button, "Order a print".
- Tests: `e2e/unique-public.spec.ts`, `e2e/unique-availability.spec.ts`.

### Available for sale (owner, 2026-12-14)
- No schema change: `originalStatus` takes one more value, "unavailable".
- **The switch** is in the section's **Status**, once the piece is on sale: artists turn it off when a piece sells elsewhere,
  or for any reason of theirs, and on again without a new approval. Their gallerist can too, viewing as them. The Art Room
  has it in its own menu: Available, Not available, Sold.
- It's stored **at once**, not with Save (`POST /api/artworks/[id]/availability`): forgetting to save would leave a sold
  piece on sale. Each change is in the audit log. Only between Available and Not available: a Reserved or Sold piece has no
  switch, and the server refuses it.
- **What visitors get**, on the artwork page, in the 3D room's window and on Originals:
  - A piece they could buy at once (price shown, at or under the cap) says **Sold out** where Buy now goes, with no price.
    On Originals that button still opens its page, as White Cube does.
  - A piece with only **Inquire to buy** keeps the button, and says Not available.
  - Prints keep selling. "Available only" leaves both out; they come after Reserved and before Sold.
  - A stored status nobody knows counts as not available.
- **The price is locked while someone is buying it** (Reserved) and once Sold, for everyone, with a warning on the price
  (`priceLockReason`, checked by the server too). If the sale falls through it's Available again, and the price with it.
- A piece taken off sale while Not available starts as Available if it's approved again.
- **Sold pieces say Sold out too** (owner, 2026-12-14: "Sold out everywhere"): the same button on Originals, instead of
  "Original sold", and on the artwork page and in the 3D room's window, instead of "Sold". Their page still offers "Ask
  about similar works" under it. In the studio and the admin the status is still called Sold.
- Guide: a 7th step in **Selling an original**, **Sold elsewhere? Switch it off**, and a line in What gallerists can do.
- Tests: `e2e/unique-availability.spec.ts`. The permission and status rules were broken on purpose: each break fails a test.

### The form, after the owner tried it (2026-12-14)
- **Photos and video:** each box says what it's for and takes a file dropped on it, which gets the box's label. The words
  are plainer: "Scale" is **In a room**; "Signature" is **Signature on the artwork**, so it isn't taken for the artist's
  own signature in Profile (the prints' certificates). A file dropped beside a box no longer opens in the tab.
- Only photos count for Front, Back, Detail and In a room: a landscape video used to be stored as "detail" and ticked
  Detail off.
- **Required** shows beside each mandatory field until it's filled in.
- "Glazing" is now "glass or acrylic".
- **cm | in, at the top right of the artwork editor** (images and Objects): the sizes of the piece, of an open edition's one
  size and of a limited edition's sheets, prints and borders are typed and read in the unit chosen. Saved, and sent to the
  lab, in cm. 24, 23.6 and 23 5/8 are all read. Its own choice in the browser (`tar.units.studio`), apart from the
  visitor's; cm by default, never by country. Weight stays in kg. Code: `src/lib/units/lengthField.ts`,
  `useStudioUnits.ts`, `ArtworkEditForm/useLengthField.ts`.
- Guide: **Show it and describe it** in Selling an original, with two pictures retaken.
- Tests: `e2e/unique-editor-form.spec.ts`, `e2e/studio-units.spec.ts`, and one in `e2e/admin-print-presentations.spec.ts`.

### UQ8 · What the insurer asks (2026-12-14)
- **Where it ships from.** `src/lib/uniqueSales/insurer.ts` is the one list: covered everywhere (the EU, Iceland,
  Liechtenstein, the UK, the US), covered abroad only (Canada, Japan, South Korea, Switzerland, Singapore, Australia, Hong
  Kong, Norway, New Zealand, Israel), and anywhere else not at all. The piece's own address counts before the artist's.
  - Not covered: **Inquire to buy only**, whatever its price: no price anywhere a visitor can read, and "Not available",
    never "Sold out", when its artist switches it off. **Ships from** says why, the price box stops promising a purchase at
    once, and the review page says it under How it sells.
  - Abroad only: the price shows; **Ships from** tells the artist that buyers in their own country write to us.
  - A gallerist reads that it's by inquiry only, never the country. For "abroad only" they read nothing: it would name one
    of ten countries.
  - **Nobody can reach "not covered" today:** an address can only be in one of the 38 countries (`PICKUP_COUNTRIES`), all
    covered. Singapore, Hong Kong and Israel are covered, and not among the 38.
- **Condition.** A note is required with marks or without, and marks need a photo of their own, labeled **Marks or flaws**.
  Checked again on the server at Send for approval and at Approve. Buyers read the note under Condition and details. Pieces
  already on sale keep selling; a draft or a piece waiting without a note shows the step as to do.
- **How to buy › Delivery, unpacking and damage:** sign for it in person; look at the box, and write any damage on the
  courier's slip before signing; film the unpacking; keep all the packaging; write to us within 48 hours. The packaging
  sentence is `KEEP_PACKAGING` (`src/lib/uniqueSales/insurer.ts`): the delivery email and the damage form use the same one
  (owner, 2026-12-14).
- **The super admin can accept the unique-piece terms for an artist** (owner, 2026-12-14; until then only the artist
  could). The audit log keeps it under the super admin's name, and the artist isn't asked again. A gallerist still can't.
- "Kept with the sale" is the sale record's (phase 2): copy the note and the photos into it, since the artist can edit them.
- Guide: **Selling an original**, its pickup address and Show it steps, and one picture retaken.
- Tests: `e2e/unique-insurance.spec.ts`, and the rules in `e2e/unique-piece-rules.spec.ts` and `e2e/unique-public.spec.ts`.
  Leaking the country to the Originals page or to a gallerist was tried on purpose: each fails a test.

**The packing of fragile pieces** (2026-12-14)
- **Which pieces:** every Object, the packing type Sculpture, glass in the answers, a fragile part, and "Framed, with glass or
  acrylic" until the answers say acrylic (`needsPackingApproval`, `src/lib/uniqueSales/packing.ts`). No other piece is asked.
- **The artist, or their gallerist:** a 9th step, **How it's packed**: a description, saved with Save, and 1 to 6 photos, stored
  at once. Without both it can't be sent for approval.
- **The super admin:** the piece's page has a **Packing** panel. They send Secursus the description and photos by hand, and
  add the written answer (PDF or image). Without it **Approve…** is off, also on the server.
- **From then on nobody changes** the description, the photos or the packing type, the super admin included. They can remove
  the approval, unless the piece has a sale that wasn't released. Adding and removing are in the audit log.
- **No courier sale without it:** a piece already on sale keeps selling, and Start a sale says what is missing. Collected or
  delivered by the artist, it isn't needed.
- **Private:** photos and file are in the private bucket. The artist and their gallerist see the photos, and the day it was
  approved, never the file nor the insurer's name. Any admin opens both. Photos are saved again without their location.
- Deleting the artwork deletes these files.
- Not known by the app: whether what Secursus approved is what it shows, if the artist changes it while they answer. Their
  approval is refused if it changed since the page was opened; compare it with what you sent.
- Test: `e2e/unique-packing.spec.ts`, and two rules in `e2e/unique-piece-rules.spec.ts`. Eight rules were broken on purpose:
  each break failed a test.

**Read in Secursus's own terms (14 Dec 2026), for the owner to settle with them in writing before release**
- **Scratches, scuffs, deformation and "other cosmetic damage" aren't covered** (6.2), and their
  [package insurance page](https://www.secursus.com/en-gb/package-insurance/) says "We insure artworks against loss and
  theft only". How to buy promises a refund or a repair for any damage, and the checkout boards say "insured for its full
  value".
- **The US:** the [European terms](https://www.secursus.com/en-gb/terms-and-conditions/) (Figural / Secursus, France) cover
  it for international shipments only; the [US terms](https://www.secursus.com/en-us/terms-and-conditions/) (Figural USA)
  cover it in full, as in the list above. If the gallery's contract is the European one, move `US` to the second list.
- Cover ends 14 days after pickup. A parcel handed over without a signature isn't covered.

### Phase 2 · Sales of originals in admin, UQ9–UQ14 (2026-12-14)
The gallery sells an original by hand: it starts a sale once it has agreed with a buyer, follows it to the delivery, and pays
the artist. No email leaves from a sale yet, and buyers, artists and gallerists have no page for one: those are phase 3.

| Step | What it added | Where |
| --- | --- | --- |
| UQ9 | `UniqueSale` reshaped, its timeline, `Inquiry`, the insurance rate and the bank details | `prisma/schema.prisma`, Sales › Pricing › **Selling an original** |
| UQ10 | The list with its stages, and the inquiries | Sales › **Unique pieces**, Sales › **Inquiries** |
| UQ11 | **Start a sale**, and the sale's record | `/admin/unique-pieces/sales/new` and `/[id]` |
| UQ12 | Bank details to copy, or a Stripe link of the sale's own; offers that end by themselves | the record, the Stripe webhook, the daily job |
| UQ13 | The artist's payout and the gallerist's cut | the record, Sales › Payouts, the gallerist's Sales page |

**Who does what** (checked on the server: `canManageOriginalSales`, `src/lib/gallerists/permissions.ts`)

| | Super admin | Another admin | Gallerist | Artist |
| --- | --- | --- | --- | --- |
| Start a sale, move it on, upload, pay | yes | — | — | — |
| Read a sale, open its files | yes | yes | — | — |
| The city it ships from, "its own commission", the bank details | yes | not sent to their page | — | — |
| Read the inquiries and tick them as handled | yes | yes | — | — |
| Delete an inquiry for good (owner, 2026-12-15: someone asks us to forget them) | yes | — | — | — |
| The split of an original of their artists, once payable | — | — | yes, never the buyer | — |

**The rules, and where they are** (`src/lib/uniqueSales/`)
- `sale.ts`: the stages, what each one needs (`whyNot`), when the artist is payable (`payableAt`), the tabs. No database.
- `saleStart.ts`: an approved and available piece only, one open sale each, everything frozen, the condition photos copied
  as the sale's own files. Where the insurer doesn't cover the route, only a delivery without the courier.
- `salePayment.ts`: Paid and Released. A payment by link that matches no waiting sale changes nothing: it's written in the
  timeline and the gallery gets an alert email.
- `salePayout.ts`: once only. A payment Stripe refuses gives the share back to be paid; one Stripe doesn't answer can only be
  tried again by Stripe, under the same key, never by hand.
- `saleRead.ts`: what each viewer receives.
- While a sale holds a piece its status can't be changed by hand, nor the piece taken off sale.

**Differences from the boards**
- No Status menu on the record: from each stage there is one way on, so **Next step** has its button, with what is missing.
- The gallerist's cut is in the Money panel and is taken off **Gallery keeps** (the board shows neither).
- A panel of its own for the artist's share. The certificate, the thank-you letter and the packing photos are phase 3's.
- Start a sale and Inquiries have no board: made of the admin's own parts (Q-UP3).
- **Delete an inquiry** (owner, 2026-12-15, a GDPR request): on Inquiries, the super admin's **Delete** asks first, then the
  inquiry goes for good (`deleteInquiry`, `src/lib/inquiry/inquiries.ts`). A sale it led to keeps its own record. The audit
  log says "Deleted an inquiry", on its artwork, with the day it was asked and the sale's reference: never who asked or what.
  Test: `e2e/unique-sales-pages.spec.ts`.
- The tabs go on two lines: eleven don't fit on one.

**Not here yet:** undoing a stage; returns and refunds (phase 6); the emails of a sale, the artist's confirmation and their
Sales page (phase 3).

**Tests:** `e2e/unique-sale-rules.spec.ts` (the stages and the money), `e2e/unique-sales.spec.ts` (each rule, through the
app's routes), `e2e/unique-sales-pages.spec.ts` (one sale from its inquiry to the payout, with the buttons). Seven secrecy
rules were broken on purpose, one at a time: each break failed a test. **Never tried: a payout that Stripe accepts** (it needs
a connected account able to receive); refusals are.

**Before the release**
1. Push the schema to **production** (with UQ1's). It warns about three new unique constraints, on new or empty columns.
2. Owner: the insurance rate and the bank details, in Sales › Pricing. Without the rate, no sale by courier can start.
3. The Privacy policy must say that inquiries are kept (name, email, phone, message), and for how long.

**Open, for the owner**
- **PLAN.md rev 205 came while this was being built.** Built from it: the 5 days, and the release by itself. Two things in it
  need new columns, so an OK first: the inquiry form asking for the delivery country and city (with company, VAT number and
  a date, optional), and the **master switch** that hides originals from buyers until launch.
- VAT, on the buyer's invoice and on the artist's: [TO CONFIRM] everywhere until the gestor answers.
- The bank details are in an email the gallery sends by hand. PLAN.md wants them only on the invoice and the order page,
  which don't exist yet; the copied text says they never change by email.
- Nobody can delete an inquiry from the admin, if its sender asks for it.
- Guide: a note at the end of **Selling an original** and of **Working for your artists**. No new picture.

### Photos and videos lose their location (2026-12-14)
A phone writes in each photo and video where it was taken: the artist's studio, so their private pickup address. They were
kept as uploaded, in files anyone can open. Now `/api/artwork-media` cleans them before they are listed
(`src/lib/artwork/withoutLocation.ts`): the photo is turned upright and saved again without its notes, at high quality and
with its colors; the video keeps every frame and its notes are blanked. The clean file has a new address and the first one is
deleted. A photo that can't be read is refused. It covers Objects and the gallery's own photos too.
- **Files from before:** `scripts/remove-photo-locations.ts` lists them, and changes nothing without `--apply` (then
  `--restore` and `--delete-backups`). Listed on 2026-12-14: **147 print originals on the live site**, all PNGs by one artist,
  and 184 copies of them in the test area. No piece photo, no video artwork.
  - A print original is never saved again: only the position inside it is blanked (`src/lib/artwork/withoutPosition.ts`), at the
    same address. All 331 were tried in memory: same picture, color profile, DPI and size.
  - 2026-12-15, owner's OK: three live ones cleaned first, for the owner to compare by eye with their backups
    (`production/location-backups/` in the private bucket). The other 144 live ones and the 184 copies wait for that check.
    Backups stay until the owner says they can go.
  - The live list again with the live site's database (read-only, 2026-12-15): no print original on the live site is in the
    private bucket yet (all 269 still at their public address, already read), so nothing was missed. One of the 144 belongs to
    an artwork that no longer exists.
- **New print originals lose their position on arrival** (owner, 2026-12-15): `storeMaster` (`src/lib/originals/masters.ts`,
  both the signed-in upload and the artist's upload link) blanks it the same way, at the same address. A place that can't come
  out this way leaves the file as it came, with a line in the log. Test: `e2e/gallerist-originals.spec.ts`.
- **Video artworks too** (owner, 2026-12-14): from the artwork's editor (`/api/upload/video`, cleaned in the storage, under a
  new address) and from the 3D editor (`/api/artworks/[id]/video`, cleaned on the way in). A WebM can carry a place when it
  was converted from a phone video: its tags are blanked the same way.
- Test: `e2e/photo-location.spec.ts`. Also checked on a real video with a place in it: same frames, no place.

### Phase 3, as built (2026-12-15)

- **UQ15 · Data.** The owner's OK on 2026-12-15, then pushed to the dev database only (additive: new nullable columns, a
  switch that starts off, an empty list). Production gets it with the release.
- **UQ16 · Originals on sale**, the launch switch: Sales › Pricing › Selling an original, first line. The super admin's,
  after a confirm, logged as a change of the originals' terms ("Originals on sale off → on"); another admin reads On or Off.
  - One question for every public read, `originalsOnSale()` (`src/lib/settings.ts`), off when it can't be read. Off:
    no original on the artwork page, its own page leads to the work's page, `/originals` and `/how-to-buy` are 404s
    (`/originals` asks in its own layout, so the 404 is a real one), no Originals menu item or How to buy link, nothing in
    the sitemap, the search text or the artwork APIs, no labeled piece photo; the server refuses an inquiry about an
    original. A print of the same work sells as before.
  - The menu and the footer read it from the root layout, once per page; the save refreshes every page already made.
  - Off, Admin › Unique pieces says "Originals are off for buyers." with a link to the switch. Everything else works.
  - Guide: **Selling an original** says buyers see an approved piece once originals are open.
  - Tests: `e2e/originals-switch.spec.ts` (run it on its own: it turns originals off for every visitor while it runs),
    the switch in `e2e/originals-pricing.spec.ts`. The specs that check what a visitor sees of an original turn it on
    and put back the owner's value (`e2e/originals-switch.ts`).
- **UQ17 · The inquiry's delivery details.** An original's inquiry form asks for the **Delivery country** (every country)
  and **City or postcode**, both required, then **Company**, **VAT number** and **Needed by**, marked "(optional)". A
  question about similar works, or a general one, asks none. The server asks for the same two and keeps the rest only when
  right (`validateInquiry`); the gallery's email has them under Delivery.
  - Admin › Inquiries: "To Berlin, Germany · company · VAT … · Needed by …", then the route: "From Portugal to Germany:
    covered by our insurer.", or why not, in amber (`src/lib/uniqueSales/inquiryRoute.ts`, from `insurer.ts`; the piece's
    own pickup country, else the artist's; countries only). The carrier's part waits for phase 4.
  - **Start a sale** from it fills in the buyer's country and city (a postcode typed there lands in City: to correct).
  - Tests: `e2e/unique-public.spec.ts` (the form, the server, what's kept, the email), `e2e/unique-sales-pages.spec.ts`
    (the route lines, the row, the prefill).
- **UQ18 · The artist confirms.** Every sale starts at **Artist confirms** (`awaiting_artist`), the piece Reserved, no
  offer yet: the artist, and their gallerist, get the email at once (`src/lib/uniqueSales/saleMail.ts`).
  - The artist's email has the only answer link: `/original-sale/answer?token=…`, signed for that sale and that ask
    (`artistAnswerLink.ts`). Opening it answers nothing: the page has **Yes, it’s available** (then **Packed and ready
    for pickup on**, from tomorrow, Madrid) and **No, it’s not available**, then **Send my answer**. The page shows the
    title, what the artist receives and the deadline; never the address, the buyer or a cut. As the newsletter's links,
    the token leaves the address bar before anything measures the visit, Google gets the page without it, and the page
    sends no referrer. The answer route is limited per address (60 a minute); a link the server didn't sign is refused
    before the database is read.
  - **Yes**: Awaiting payment, the pickup day kept, and the offer's 5 days start then. **No**: Released, the piece
    **Unavailable** for the artist to set back. Either one once, before the deadline, from the latest ask; the gallery
    gets an alert ("… Send the offer"). Signed on the timeline with the artist's name (`artist:<id>`).
  - 48 hours to answer, one reminder after 24, then the sale is released and the piece Unavailable: an hourly job,
    `/api/cron/unique-sales` (vercel.json, `0 * * * *`, `CRON_SECRET`).
  - Admin: the new tab **Artist confirms**; the record says until when and whether they were reminded, with **Ask
    again…** (super admin, audited `sale.ask-artist`): a new email, new links, 48 hours again; the old links stop working.
    **Release…** works meanwhile and tells the artist. Delivery, shipping and insurance can be changed before the yes; the
    offer's end and the artist's invoice can't. Any release now emails the artist and their gallerist ("didn't go ahead").
  - Guide: **Selling an original**, a note "When a buyer wants it".
  - Tests: `e2e/unique-sale-artist.spec.ts` (the start, the page, Yes, No, old and late links, the reminder and the
    deadline, who is emailed what). The older sale specs get the artist's Yes first (`artistSaysYes`).
- **UQ19 · Packing, with UQ21's page for the artist.** Studio › Sales starts with **Originals**: each sale of theirs, their
  turn first, its stage in their words, what they receive and what to do next (`src/lib/uniqueSales/artistSale.ts`).
  Each opens `/dashboard/sales/originals/<id>`: the answer (the same Yes / No as the email's page), the pickup day
  (from tomorrow, changeable until Ready for pickup), the packing, their invoice, and when they're paid. Never the buyer,
  where it goes, the gallery's share or a gallerist's cut: the server doesn't read them for this page.
  - Whoever may view the studio as the artist sees it too (their gallerist, the super admin); anyone else gets the
    not-found page and the API a 404 (`studioSaleRoute.ts`). An answer or **It’s packed** given for the artist is signed
    with that person's own name and logged (`sale.for-artist`). Print sales keep their rule: a gallerist viewing as the
    artist doesn't see them, so Sales shows her the originals alone.
  - Packing is for a parcel only (our courier or the artist's own; nothing for a piece handed over in person), once paid:
    the checklist of the packing type frozen when the piece went on sale (`saleChecklist`), with the approved packing
    first for a piece our insurer approved; photos in two steps, **The work** then **The packed parcel**, 2 to 8 each,
    saved again as JPEG so nothing a camera wrote stays, where it was taken above all. Ticks show at once and save one by
    one. **It’s packed** is on once every item and both steps are done: it stamps `packedAt`, moves Paid to Packing and
    locks it all.
  - **Ready for pickup** needs `packedAt` for a parcel. The record's **Packing** panel has the checklist, the photos and
    a link to the approved packing.
  - The artist's invoice goes up on their page once the piece is on its way (the same `artist_invoice` as the admin's).
  - Guide: **Selling an original**, "When a buyer wants it" (also from Sales) and "When we sell it" (the packing, the
    invoice).
  - Tests: `e2e/unique-sale-studio.spec.ts` (the list and page, nobody else's, the gallerist answering for the artist,
    the pickup day, the packing and its photos' metadata, in person, the invoice), the rule in
    `e2e/unique-sale-rules.spec.ts`, the older sale specs pack first.
- **UQ20 · Certificate of authenticity and thank-you letter.** Made by the server when the buyer pays, by hand or by
  link (`src/lib/uniqueSales/saleDocuments.ts`): two PDFs kept with the sale's documents, as **Certificate of
  authenticity, UP-0042.pdf** and **Thank-you letter, UP-0042.pdf**, on the timeline as "Made: …" by itself. They are
  the gallery's: nobody uploads one (`isDocumentKind` refuses them), and they are made once.
  - What they say comes from the sale as it was frozen (`saleDocumentData.ts`): the certificate has no buyer and no
    price; the letter has the buyer's first name only (the first word of the name). The artwork's picture goes on the
    certificate as a JPEG; if it can't be read, the certificate goes without it.
  - The artist's "Sold" email has both attached (Resend attachments, `sendEmail`'s new fourth argument); their
    gallerist's copy has neither. Handed over in person, the email has no packing, only "hand both over with the work".
    If they couldn't be made, the email says they're on the sale's page.
  - The artist downloads them on their sale page (**To print and put in the parcel**, or **To print and hand over**); the
    admin on the record's **Documents**, with **Make the certificate and the letter** when either is missing.
  - The sale's email links now open the artist's own sale page.
  - Tests: `e2e/unique-sale-studio.spec.ts` (made at payment, once, downloaded by the artist and the admin and nobody
    else, made again from the record, never uploaded; nothing of the buyer, the first name; the attachments), the link
    payment in `e2e/unique-sales.spec.ts`.
- **UQ21 · The gallerist's side.** Gallerist › Sales starts with **Originals in progress**
  (`src/lib/uniqueSales/galleristSale.ts`, `GalleristOriginals`): her artists' sales not yet released or paid out, the
  artist's turn first, each with its stage in the artist's words, what the artist has to do next and by when ("… answers
  by …", "… packs it by …, with the checklist and the photos", "… sends us their invoice"), and **Your cut** once the
  buyer has paid ("Your cut is fixed when the buyer pays" before). **Open as {artist}** opens that sale's page in their
  studio (`openAs`), to answer or pack for them, signed and logged as herself (UQ19). Hers: a sale whose cut was fixed
  for her, or not fixed and of an artist she manages now. Never the buyer, where it goes or the pickup address: the list
  doesn't read them.
  - Her cut off, she has no Sales page (docs/gallerist-cut): her emails' button then says **Open your artists** and opens
    her home. See open points: she has no way to a sale then.
  - Guide: **Working for your artists**, the Sales note.
  - Tests: `e2e/unique-sale-studio.spec.ts` (her list, nobody else's artist, nothing of the buyer even in what the page
    carries, Open as, her cut once paid, her email's button with the cut on and off). Five rules broken on purpose,
    five caught.
- **UQ22 · The emails of each stage.** Every stage now sends its email to the artist and their gallerist
  (`sendSaleStage`): the ask, the reminder, confirmed, not available, no answer, released (UQ18); **Sold** at payment,
  with the two PDFs (UQ20); **Ready for pickup**, **On its way** and **Delivered** on the owner's moves (`moveSale`);
  **Paid** when the artist is paid by hand. Paid by Stripe, the artist keeps Stripe's payout email and only their
  gallerist gets the stage's. The gallery's alerts as in UQ18.
  - The words follow how it leaves: our courier ("the courier comes on …"), the artist's own service ("ready to ship …
    send us its tracking number"), or in person ("ready to hand over"). Packing to Paid sends nothing.
  - The artist's button opens that sale's page; the gallerist's her Sales, or her artists while her cut is off.
  - Tests: the words in `e2e/unique-sale-emails.spec.ts`, who gets what in `e2e/unique-sale-studio.spec.ts` and
    `e2e/unique-sale-artist.spec.ts`. That a move sends them isn't tested: e2e sends no email and records none.
- **UQ23 · The checks.** One more test runs a sale to Delivered, tracked and insured, and proves that nothing of the
  buyer (name, email, phone, address, city, country, notes), the tracking number or the gallerist's cut is on the
  artist's Sales or sale page, in what those pages carry, or in any email of any stage to the artist; the gallerist's
  copies have her cut and nothing of the buyer (`e2e/unique-sale-studio.spec.ts`). The PDFs: what they say is checked
  the same way (UQ20). Originals off, a visitor still finds nothing, the artist's answer page included
  (`e2e/originals-switch.spec.ts`, run on its own).
  - Guide: **Selling an original** (the answer, the packing, the photos, the PDFs, the invoice, when they're paid) and
    **Working for your artists** (Originals in progress, Open as) are current; `pnpm guide:check` clean.
