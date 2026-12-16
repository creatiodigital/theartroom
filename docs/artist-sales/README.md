# Artist studio: Print sales, How it works, Send us a message

Owner's decisions, 2026-11-30. Planned with Design Claude. **Status: approved by the owner 2026-11-30, ready to
build (steps S1–S4 below). Branch per the owner's instructions.**

Designs in `designs/` (copies; the source of truth is the canvas
https://claude.ai/code/artifact/1c67b110-8e51-446b-919d-6be9394a3341):

| File | What it shows |
|---|---|
| `sales-desktop.dc.html` | `/dashboard/sales`, desktop. Tweaks: **Empty state** |
| `sales-phone.dc.html` | `/dashboard/sales`, phone |
| `studio-home.dc.html` | `/dashboard` with the new **Sales** card, the **Sales** and **How it works** menu items and the message box |
| `how-it-works.dc.html` | `/dashboard/how-it-works` with the message box (Play to see the sent state) |

Sample data on the boards (titles, amounts, dates) is made up. Read the boards' source for layout and copy; don't copy
their markup or script. The studio keeps its radii (the square-corners rule is for visitors only).

## Why (owner)

Artists from all over the world will join, people the owner has never met. They need a reason to trust that every
print sale is reported to them. Today they only hear about a sale when they get paid. This adds a **sales history in
their own studio, filled automatically from the orders**, so no sale depends on someone remembering to tell them. It is
"a small token of trust", backed by the artist agreement, not an audit tool: no Stripe data, no statuses, no buyer data.

## Rules (owner)

1. **Prints only**: paid shop orders (checkout items). **Not** unique pieces (`UniqueSale`, later, separately), **not**
   off-platform copies (`OffPlatformOrder`: gifts, artist copies, test prints).
2. **Only finished sales.** A sale appears once the print was **delivered** and the artist **paid** for it. No pending,
   in-production or shipped rows, and no status labels anywhere.
3. **Never the buyer.** No name, email, address, country or anything else about the buyer, not even in the query's
   result: select explicitly, never `include` the order's buyer fields.
4. **Basic info only.** No size, paper, frame, border or any other print configuration, and no sale price. What the
   artist earns does not depend on the buyer's choices.
5. **Limited editions show the number and the variant** ("No. 5 of 25 · Small"): each numbered copy is an individual
   work, so the artist must know exactly which copy sold.

## S1 · Print sales page (`/dashboard/sales`)

**Which rows.** One row per sold line for the signed-in artist (impersonation works as on the other studio pages):

- `PrintOrderItem` with `artistUserId` = the artist, `paidOutAt` set, `transferStatus` not `'reversed'`, and its order's
  `paymentStatus` not `'refunded'`.
- Legacy single-print orders: `PrintOrder` with no items (`items: none`), same three conditions on the header fields
  (same split as `listArtistPayouts()` in `src/app/admin/orders/actions.ts`).

**Each row** (design: Delivered · Artwork · Edition · You earned · Paid to you):

| Column | Source |
|---|---|
| Delivered | When the order reached Complete (delivered). Use the recorded event/timestamp for that step; if no reliable delivery date is stored, stop and ask (no migration without asking). |
| Artwork | Artwork thumbnail + title (links to the artwork in the artist's library), "Print" underneath |
| Edition | Limited: **"No. {number} of {editionSize}"** bold, "Limited edition · {variant.name}" underneath, from `editionNumbers` → `variant`. Quantity > 1 lists every number ("No. 29, 30 of 50"). Open edition: "Open edition", grey. |
| You earned | `artistCents` (line total), in the order's currency, with the existing money formatter |
| Paid to you | "Paid {paidOutAt}" (green, as drawn) |

**Page.**
- Title **Print sales**, sub: *Every print of your work bought in our shop. Each sale appears here on its own once the
  print has been delivered and you've been paid, 14 days later. Unique pieces are not included.*
- Right of the title: **Year** select (years that have rows + "All years"; default the current year) and **Download
  CSV** (outline). CSV is client-side over the loaded rows: Delivered, Artwork, Edition type, Variant, Number, Edition
  size, Earned, Currency, Paid on. No buyer columns.
- Three summary cards: **Prints sold in {year}** (sum of quantities), **You earned in {year}**, **Since you joined**
  (amount + "{n} prints").
- Rows grouped by month of delivery, newest first; each month header shows "{n} prints · {amount}". Totals row at the
  bottom for the year.
- Footnote with lock icon: *Only completed sales are listed. Buyers stay anonymous, so no names or addresses are shown.*
  + link **→ How sales and payments work** (`/dashboard/how-it-works`).
- Empty: *No prints sold yet* / *When a print of your work reaches its buyer, it will appear here with the date and
  what you earned.*
- Phone: cards as drawn (thumbnail, title, "Print · delivered {date}", edition line; earned + paid on the right), 44 px
  touch targets, CSV button stays.
- Mixed currencies (if ever): totals per currency, never added together.

## S2 · Studio home and menu

- Menu (`src/components/dashboard/shell/studioNav.ts`): add **Sales** between Profile and Payouts (receipt icon, as
  drawn), and **How it works** in the lower group above the artist's name (question icon).
- Home cards: four, in this order: **Artworks**, **Sales**, **Profile**, **Payouts**. The Sales card: *Every print of your
  work bought in our shop. Last print delivered on {date}.*, this year's earnings + "{n} prints in {year}" under a hairline,
  **See your sales →**. With no sales yet: *Every print of your work bought in our shop will be listed here.* and no
  figures.
- Home sub line: *Your exhibitions, artworks, sales and profile, all in one place.*
- The message box (S4) goes under My exhibitions.

## S3 · How it works (`/dashboard/how-it-works`)

A static page; copy exactly as on the board (`how-it-works.dc.html`), checked against the code below. Sections: the 5
steps (order → print → ships → arrives → paid 14 days later, appears in Print sales), What you earn, What we take care
of, Limited editions, If something goes wrong, Buyers' privacy, Unique pieces, Your agreement, and the message box.

Facts the copy relies on (from `docs/order-lifecycle-flows.md` and the schema). If the code disagrees, the code wins:
fix the copy and note it in Built notes.
- Artist paid after delivery behind the 14-day gate.
- Artist's share: `Artwork.printPriceCents` for open editions, `LimitedVariant.priceCents` per variant for limited ones.
  Paper, frame and other wizard choices never change it.
- Cancel or refund frees the edition number; a reprint keeps the same number and doesn't touch the payout.

Placeholders the owner fills before release (leave them visible as `[…]` until then):
- `[SIGNED DATE]` in "Your agreement". If there is no stored agreement date or document, hide the date and the **Read
  your agreement** button; keep the promise sentence.
- `[2 working days]` reply time (also in S4).

## S4 · "Have a question? Send us a message." (studio home + How it works)

One shared component, used in both places.
- Title **Have a question? Send us a message.**, sub *Anything at all, big or small. It comes straight to us, and we'll
  reply by email.* One textarea (visually hidden label "Your message"), note *We'll reply to {artist email}, usually
  within [2 working days].*, black **Send message** button.
- Sent: green status *Thank you, your message is on its way. We'll reply at {email}.* + **Send another**.
- **No chat.** A new route (e.g. `POST /api/studio/message`, signed-in artists only; under impersonation it sends as
  the artist and says so in the email) emails the gallery owner with **Reply-To = the artist's email**, subject
  "Message from {artist name}", body = the text + artist name, email and a link to the artist in the admin.
- Safeguards like `/api/feedback`: same origin, JSON, size cap, per-artist rate limit, the message never in logs or
  errors.
- **Email only, nothing stored** (storing would need a new table = migration: ask first if wanted later). If the email
  fails, show an error and keep the text in the box so it isn't lost.

## Build order

S1 (data + page) → S2 (menu, home card) → S4 (component + route) → S3 (page). Per step: type check, lint, unit tests of
what you touched (the S1 query: only own rows, refunded/reversed excluded, off-platform and unique excluded, no buyer
fields selected), a quick look in the browser. E2E at the end: an artist sees only their delivered + paid lines;
another artist sees none of them; the message route emails with Reply-To.

Add a "Built" note per step at the bottom of this file. Open points go in a **Questions** section here.

## Later (not now)

- Unique pieces in Sales (a "Prints / Unique pieces" switch at the top), when `docs/unique-sales/` is built.
- An email to the artist when a sale is completed; an edition register per artwork.

## Built

- **S1** (2026-11-30): `/dashboard/sales`. Query `src/lib/artistSales/listArtistSales.ts` (explicit selects, no buyer field;
  every payout action requires the order delivered, so a paid line was delivered; "Delivered" = the FIRST "Marked
  delivered" event, else `PrintOrder.shippedAt`, else the payout date, so a line in a replacement reprint stays with its
  first date; manual payouts are `paid_manual`, older rows may have no status, only `reversed` is dropped). View helpers `salesView.ts` (year, months, per-currency totals, CSV), action
  `src/app/dashboard/sales/actions.ts`, page `src/components/dashboard/Sales/`. Title uses the studio's page header (sans),
  not the board's serif: the greeting stays the studio's only serif heading. The year list always holds the current year;
  a year with no sales says "No prints sold in {year}". CSV = the rows of the chosen year, with a UTF-8 BOM (Excel keeps
  accents). Spec `e2e/artist-sales.spec.ts`.
- **S2** (2026-11-30): menu **Sales** (Phosphor Receipt) between Profile and Payouts, **How it works** (Question) first in
  the foot above the artist's name (`studioNav.ts`, `StudioMenuBody.tsx`). Home: four cards Artworks, Sales, Profile,
  Payouts; the Sales card reads the same `getMySales` action (rows filed under the user they were read for, so an
  impersonation switch never shows the previous artist's), "Last print delivered on {12 November}" (year added when not
  this year), this year's total + "{n} prints in {year}" under a hairline; plain line until the first sale. New sub line.
  `e2e/studio-shell.spec.ts` checks the Sales item.
- **S4** (2026-11-30): `StudioMessageBox` (`src/components/dashboard/StudioMessageBox/`), on the home under My
  exhibitions; shown only when the effective user is an artist. `POST /api/studio/message`: same origin, JSON, size cap,
  5 per 10 minutes and 30 a day per artist, counted only for a message that passed validation, artists only (an admin in their own studio gets 403; impersonating, it sends
  as the artist with a "Sent by {admin}" line). Email `src/lib/emails/studioMessageAdminNotification.ts` to the gallery
  address, Reply-To = the artist, subject "Message from {name}" (one sanitized line). No page per artist exists in the
  admin, so the email links to **Artists** (`/admin/users?type=artists`) and the artist's public page. Nothing stored; a
  failed send shows an error and keeps the text. Empty box: silent until Send. The box caps the text at 5,000
  characters; a longer one (pasted, scripted) gets "Your message is too long…". `[2 working days]` left visible.
  Spec `e2e/studio-message.spec.ts`.
- **S3** (2026-11-30): `/dashboard/how-it-works` (`src/components/dashboard/HowItWorks/`), static, with the S4 box. Copy
  as the board except where the code won: step 5 "Your earnings are sent to your bank" (no "via Stripe": payouts are
  manual bank transfers today, `paid_manual`; Connect is kept for later); Limited editions "If an order is cancelled
  before its print is made, that number goes back on sale" (from production start a number is never released,
  `stageAllowsEditionRelease`); no agreement date or document is stored, so "Your agreement" drops `[SIGNED DATE]` and
  the **Read your agreement** button and reads "Everything on this page is part of your agreement with us." + the
  promise. The 14-day wait is the admin's payout step (docs/order-lifecycle-flows.md), not enforced in code. The
  board's own box copy ("Your question", "We'll answer at") follows S4's single component. Icons (Phosphor): Coins,
  Package, "No.", ArrowsClockwise, ShieldCheck, Diamond.
- **2026-12-11 (owner, on `feat/AR-199-add-artist-guide`):** "How it works" is now **How selling works** (menu row, page
  title, browser title; the address stays `/dashboard/how-it-works`) and sits under Payouts after a divider, with
  Guide, as full-size rows. The foot keeps the artist's name, public page, Change password and Log out. Owner: the
  foot was too hidden, and "How it works" didn't say what works. The boards still show the old foot.
- **2026-12-13 (docs/unique-sales UQ7):** **Unique pieces** now says how an original is priced, approved and paid, not "by
  inquiry, agreed with you one by one". The board still shows the old words.

## Questions

- **Q1 (S1) Reprint after payout. Resolved 2026-11-30 (final review):** a paid line keeps showing during and after a
  replacement reprint, with its first delivery date (the reprint keeps the payout; otherwise a paid sale vanished, for
  good if the replacement was then cancelled).
- **Q2 (S3) Agreement.** When the signed agreement (date or PDF) is stored per artist, the date and **Read your
  agreement** come back. Where will it live? (A column or a file per artist = a migration: ask first.)
- **Q3 (final review) Open-edition lines of several prints.** A cart line can hold 3 copies of an open edition: the row
  reads "Open edition · €318.00" with no count (the cards do count 3), and the CSV has no Quantity column (not in the
  spec's list). Show "Open edition · 3 prints" and add a Quantity column?
- **Q4 (final review) "Your agreement" wording.** With no stored date, S3 says "Everything on this page is part of your
  agreement with us." That makes the page contractual (the 14-day wait included, which is the admin's step, not code).
  Keep it, or drop the sentence and keep only the promise?
