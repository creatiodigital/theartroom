# Gallerist cut: a share of the gallery commission for the gallerist

Owner's request, 2026-12-04. Planned with Design Claude. **Status: approved by the owner 2026-12-04 ("looks good"),
including Design Claude's defaults 8–17, ready to build GC1–GC6.** Builds on `docs/gallerists/` (G1–G6, built on
`feat/gallerists`, not yet merged into `develop`): work on a new branch `feat/gallerist-cut` from `feat/gallerists`.

Designs in `designs/` (copies; the source of truth is the canvas
https://claude.ai/code/artifact/30dcefc7-413a-4add-bd27-8dad91a78bb5):

| File | What it shows | Step |
|---|---|---|
| `Main.dc.html` | Overview: the money on one print, the rules, the board index | — |
| `admin-cuts.dc.html` | **THE PANEL.** Admin › Team › Gallerists: every gallerist with the artists they manage and each artist's cut, in one table; inline edit with the money example; totals for the year | GC2 |
| `admin-cut-states.dc.html` | Change-a-cut confirmation (before / after in euros), row menu, cut history, field states, the note in the Assign / Move / Managed-by dialogs, the gallerist detail page's Artists section, empty panel | GC2 |
| `admin-order-money.dc.html` | Order detail Money panel: **My cut / Gallerist cut** under Gallery cut; the states of that line; one Analytics card | GC3 |
| `admin-gallerist-payouts.dc.html` | Admin › Payouts › **Gallerists** tab: monthly statements, To pay / Paid, Mark paid dialog | GC4 |
| `gallerist-sales.dc.html`, `gallerist-sales-phone.dc.html` | Gallerist › **Sales**, desktop and phone, modeled on `/dashboard/sales` | GC5 |
| `gallerist-home-sales.dc.html` | Gallerist home Sales card, empty card and empty page, a refund after payment | GC5 |

Sample data on the boards (names, titles, amounts, rates) is made up. The rates on the boards (30% open, 35% limited)
stand for whatever Sales › Pricing holds: read them from `SiteSettings`, never write them in code.
Read the boards' source for layout and copy; don't copy their markup or script. The gallerist area keeps its radii.

## Why (owner)

"The gallerist will have a cut of the gallery's cut. This will be variable. I will need to automate this." The owner
wants more artists and artists' representatives on the platform, so he doesn't have to handle so much himself. A
gallerist who brings and looks after an artist earns part of what the gallery earns on that artist's prints.

## The owner's decisions

From the request (2026-12-04):
1. The gallerist's cut is a **percentage of the gallery's commission**. The buyer's price and the artist's earnings
   don't change.
2. **One percentage per artist** the gallerist manages, set by the admin. No single percentage per gallerist.
3. **The panel:** Admin › Gallerists shows **all gallerists at once**, each with the artists they manage and each
   artist's percentage, in one table, and the percentage is edited there. (Owner: "a clear panel for me: a table of
   gallerists, the artists they manage, and the cuts per artist.") The gallerist's detail page shows the same rows.
4. The admin sees **My cut / Gallerist cut** on every sale of a gallerist's artist.
5. The gallerist gets a **Sales** section like the artist's Print sales page: every print of their artists sold
   through the shop's checkout.
6. **Only completed sales, exactly like the artist's Print sales**: a sale appears, and its cut counts, only when the
   order is **Done** (the print delivered and the artist paid). No pending rows, no statuses. (Owner, 2026-12-04.)
7. **Prints only.** Unique pieces stay out until the owner decides. *(Owner 2026-12-12: gallerists will get a cut on unique pieces too, same rules; see `docs/unique-sales/PLAN.md`. Not built yet.)*

Design Claude's defaults, 2026-12-04, approved with the designs the same day (the owner skipped the questions; each
is the recommended option):
8. **Base:** the cut is a % of the line's stored `galleryCents` (the gross commission, before Stripe fees). One % per
   artist covers open and limited editions (the commission itself differs by edition type; the cut % doesn't).
9. **Fixed at payment:** when the buyer pays, each line stores its gallerist, the % and the cut amount. Changing a %
   or moving the artist never changes a sale already paid. The gallerist who managed the artist then keeps that cut,
   even after a move or a deactivation.
10. **A % change applies to new sales only**, with a history ("20% since 4 Dec · was 15%").
11. **A newly assigned artist has no cut until the admin sets one.** The panel flags it ("No cut set", amber);
    sales in the meantime carry no cut. 0% set on purpose is a normal value, not flagged.
12. **Paid by hand, monthly:** cuts earned (orders Done) in a month form that gallerist's **statement**; the admin
    pays it by his usual transfer early the next month and records it with **Mark paid** (method, date, reference,
    the gallerist's invoice number). No Stripe Connect for gallerists for now (no payout setup board).
13. **Refunds:** before the order is Done, the cut is cancelled with the sale. After the gallerist was paid, it's
    taken off their next statement (a negative row).
14. **The gallerist sees** per sale: delivered date, artwork, artist, edition (number and variant for limited), the %
    and their cut. **Never** the buyer, the sale price or the artist's earnings.
15. **Artists see nothing new.** They aren't told their gallerist's %.
16. **Emails:** one, when a statement is marked paid ("We paid your November statement: €104.70."). None per sale.
17. **Invoicing / VAT:** not designed. The gallerist may have to invoice the gallery for their commission; the Mark
    paid dialog only keeps their invoice number. **The owner checks the tax side with his accountant.**

## Rules (for the build)

1. **Never a constant for a rate.** The commission rates come from `SiteSettings.galleryCommissionPct` /
   `galleryCommissionLimitedPct` (Sales › Pricing); the cut % from the artist's current cut; a sold line's money from
   what it stored at payment. The panel's euro example reads the live rates.
2. **No double counting.** A gallerist's own artworks are artist sales (My artist studio › Sales), never cuts. Artists
   managed by the admin (no gallerist) have no cut.
3. **Same "which rows" as `/dashboard/sales`** (docs/artist-sales S1): line's `paidOutAt` set, `transferStatus` not
   `reversed`, order not refunded; legacy single-print orders the same way. Then: the line has a stored gallerist cut
   for this gallerist.
4. **Never the buyer**: select explicitly, as in `listArtistSales`.
5. **Server-side**: a gallerist reads only their own cuts; the panel, statements and Mark paid are admin-only
   (`requirePermission`), and every cut change and Mark paid goes to the audit log.
6. Amounts in cents, per currency; never add currencies together.
7. Copy names the gallerist or says "they", never "she" or "he". American spelling.

## GC1 · Data (DATABASE CHANGE: owner approves the schema first)

- The current cut per managed artist: e.g. on `User` (`galleristCutPct` nullable = no cut set, plus when and by whom)
  **and** a history table (`GalleristCutChange`: artist, gallerist, old %, new %, at, by) for "since … · was …".
- On `PrintOrderItem` (and the legacy `PrintOrder` path): `galleristUserId`, `galleristCutPct`, `galleristCents`,
  written **at payment** (where `artistCents` / `galleryCents` are written today), from the artist's `managedById` and
  current cut. No cut set or no gallerist: nulls.
- Statements: `GalleristStatement` (gallerist, month, currency, total cents, status, paid at, method, reference,
  invoice number, by) and a link from each counted line (or a statement-line table), including negative refund lines.
- Backfill: none. Sales paid before GC1 have no cut (say so on the panel's first year if needed).

## GC2 · The panel (Admin › Team › Gallerists)

As `admin-cuts.dc.html` and `admin-cut-states.dc.html`. Replaces today's list table; the gallerist detail page keeps
its sections and its Artists section gains the Cut column.
- Header: eyebrow Team, **Gallerists**, sub *Who manages which artists, and each artist's cut of the gallery
  commission.*, Export CSV, Invite gallerist.
- Four cards for the chosen year: Commission on gallerists' artists, Gallerists got, You kept, Artists without a cut
  (amber when > 0, names them).
- The rates line: the live commission rates and a link to Sales › Pricing.
- Toolbar: search (gallerists and artists), All / Without a cut (n), gallerist status (Active / Invited /
  Deactivated / All), Year, Collapse all.
- **One table**, grouped by gallerist: the group row (collapse, avatar with online dot, name, artist count, "n without
  a cut", today's status line: online / last active / exhibitions in progress, the year's totals, ⋮ with today's
  gallerist menu). Under it one row per artist: name, **cut** (a button "20% ✎"; "No cut set" + **Set cut** when
  never set), "since … · was …", Prints, Commission, Gallerist got, You kept, ⋮ (Edit cut, Cut history, Open artist,
  Move…, Remove…). Invited gallerists without artists: one row with **Assign artists…**. Deactivated: collapsed,
  past totals only. A totals row at the bottom. Under the table: how many artists the admin manages directly.
- **Editing:** the cut turns into a % field with Save / Cancel; under the row a blue box with the live example on an
  artist price of €200, open and limited ("the gallery earns €60 (30%). Maria gets €15 (25%), you keep €45"), "Was
  20%. Applies to prints paid from now on…". Save opens the confirm dialog (before / after table). 0–100, one decimal.
- Year totals use the lines' stored cuts and the orders' Done date.

## GC3 · My cut / Gallerist cut on a sale

As `admin-order-money.dc.html`. Order detail Money panel: under **Gallery cut**, two indented lines **My cut** and
**Gallerist cut · {name}, {%}** with its state ("Earned when the order is Done" / "Earned {date} · on {name}'s {month}
statement" / "· paid {date}" / cancelled / taken back). Only when the line has a cut. Cart orders: the same lines in
each item's payout block. Analytics: one card "Gallery commission, this year · You kept … · gallerists …".

## GC4 · Payouts › Gallerists (statements)

As `admin-gallerist-payouts.dc.html`. Payouts gets an **Artists / Gallerists** switch (Artists = today's page). The
Gallerists view: amber callout when statements are ready to pay, filters Year / Gallerist / status, rows Month ·
Gallerist · Prints · Cuts · Status (To pay / Paid {date} + method and reference) · **Statement** (a page or PDF/CSV of
the month's lines, the same columns the gallerist sees) · **Mark paid…** (dialog: amount, method, paid on, reference,
the gallerist's invoice number; records only, no money moves; emails the gallerist). Totals row. A statement closes
on the 1st for the month before.

## GC5 · Gallerist › Sales

As `gallerist-sales*.dc.html` and `gallerist-home-sales.dc.html`, modeled on `/dashboard/sales`.
- Menu: **Sales** (Phosphor Receipt) after Exhibitions. Home: a Sales card (last delivery date, this year's total,
  "n prints in {year}", See your sales →; before the first sale, the line only).
- Page: title **Sales**, sub *Every print of your artists bought in our shop, with your cut of the gallery commission.
  Each sale appears here once the order is Done: the print delivered and the artist paid, 14 days later. We pay you
  each month for the month before. Unique pieces are not included.* Year select, Download CSV.
- Cards: Prints sold in {year}, You earned in {year}, To be paid (the open month).
- Artist filter. Rows by month (header "{n} prints · {amount}" and **Paid {date}** or "so far · to be paid in early
  {next month}"): Delivered · Artwork (thumbnail, title, Print) · Artist · Edition (as artist-sales) · Your cut (%) ·
  You earned. A refund after payment is a negative row. Totals row.
- Footnote: only completed sales; buyers anonymous; no sale prices or artists' earnings. Link to My artist studio ›
  Sales for their own artworks.
- Empty: *No prints sold yet* / *When an order for one of your artists is Done (the print delivered and the artist
  paid), it appears here with your cut.* Phone: cards as drawn, 44 px targets.
- CSV: Delivered, Artwork, Artist, Edition type, Variant, Number, Edition size, Cut %, Earned, Currency, Statement
  month, Paid on. No buyer columns.
- Update `docs/gallerists` / the permissions page copy: a gallerist now sees **their own cuts** (still no sales,
  buyers or artist earnings).

## GC6 · Checks

Unit tests of the cut maths (rounding to the cent, 0%, no cut set, limited vs open), of "which rows" and of refunds
before/after a statement; API tests that a gallerist can't read another gallerist's cuts, the panel or statements,
and that changing a % or moving an artist leaves paid lines untouched. E2E at the end.

## Build order

GC1 (schema, ask first) → GC2 → GC3 → GC5 → GC4 → GC6. Q-GC2 and Q-GC3 are built as proposed unless the owner
says otherwise. Add a "Built" note per step below; open points go in
**Questions**.

## Questions (for the owner)

- **Q-GC1** Invoicing / VAT on the gallerists' commission (decision 17): the owner checks with his accountant. Build
  only what decision 17 says meanwhile.
- **Q-GC2** Cart orders with several artists: the order becomes Done only when every artist is paid. The cut follows
  each line (its own artist's payout), like the artist's Sales page. OK?
- **Q-GC3** Rounding: the cut rounds to the cent per line (half up), and "You keep" is the rest, so the two always add
  up to the line's commission. OK?
Closed as built: Q-GC7 (2026-12-07), Settle… for an active gallerist whose cut is turned off with a negative balance.
The owner never pays a gallerist before the refund window is over, so it can only come from a later refund.
Answered: Q-GC6 (2026-12-07): no note column, Settle…'s note stays in `reference`.
Answered and built: Q-GC4 and Q-GC5 (2026-12-04), see **Q-GC4 + Q-GC5** under Built.

## Built

**GC1 · Data (2026-12-04, `feat/gallerist-cut`).**
- Schema (owner OK and applied on dev 2026-12-04): `User.galleristCutPct` (Float, null = no cut set) +
  `galleristCutChangedAt` / `galleristCutChangedById`; on `PrintOrderItem` and `PrintOrder` (legacy single print only)
  `galleristUserId` (FK, Restrict), `galleristCutPct`, `galleristCents`; new `GalleristCutChange` (artist, gallerist
  id + name, old %, new %, at, by), `GalleristStatement` (gallerist, year, month (Europe/Madrid), currency, total,
  paid at, method, reference, invoice number, recorded by; one per gallerist, month and currency, written by Mark
  paid) and `GalleristStatementLine` (a cut or a refund, on a cart line or a legacy order; each paid once and taken
  back once at most). The orders' existing relations to User got names (Prisma only; no DB change). No backfill.
- **Stored when the buyer pays:** `createPrintOrderFromCart` (in the transaction that writes the lines) and
  `createPrintOrderFromPaymentIntent` read the artist's gallerist and cut at that moment (`cutsAtPayment`) and store
  them on each line; never recomputed. No cut: an artist The Art Room manages, a manager who isn't an active or
  invited gallerist, a gallerist's own artwork, no cut set. 0 % stores 0.
- **Maths** (`src/lib/galleristCut/cutMath.ts`, pure, client-safe): `galleristCutCents` = commission × %, half up
  to the cent, worked in tenths of a percent (Q-GC3); `youKeepCents` is the rest; `parseCutPct` (0–100, one
  decimal, "12,5" too); `cutFor` (which lines get one); `formatCutPct`.
- **Reset on a move** (decision 11): assigning, moving or removing an artist (`setManagedBy`: Assign artists…,
  Move to, Remove from, Managed by…, Add user's Managed by, Cancel invite) and Deactivate gallerist set their cut to
  "no cut set" and write a `GalleristCutChange`; the audit log's Reassigned line says "Cut 20% → no cut set" when
  there was one. An artist a gallerist adds gets a history row too (theirs, no cut set).
- Tests: `e2e/gallerist-cut-math.spec.ts` (rounding, 0 %, limits, which lines), `e2e/gallerist-cut-payment.spec.ts`
  (orders built as the webhook builds them, no Stripe: what each line stores; a new % or a move leaves paid lines
  untouched; the reset and its history and audit), and `gallerist-management.spec.ts` again: 12/12. Helpers:
  `e2e/gallerist-cut-helpers.ts`; the gallerist fixture's teardown now removes its orders and statements first.

**GC2 · The panel (2026-12-04, `feat/gallerist-cut`).**
- **Admin › Team › Gallerists** is the cuts panel (`AdminGallerists`, `src/lib/galleristCut/panel.ts`): header
  with Export CSV and Invite gallerist; the four cards (amber "Artists without a cut" names them); the live rates
  line from Sales › Pricing; toolbar (search gallerists or artists, All / Without a cut (n), Active / Invited /
  Deactivated / All (default All, as drawn), Year (`?year=`, years with Done cuts + this one), Collapse all / Expand
  all); one table grouped by gallerist (group row: chevron, avatar with the online dot, "· n artists", "n without a
  cut", the status line, the year's totals, the gallerist ⋮ of G6 plus Assign artists…); artist rows (cut button or
  amber "No cut set" + Set cut, "since 4 Dec · was 15%" / "assigned 3 Dec" opening the history, Prints, Commission,
  Gallerist got, You kept, ⋮); invited without artists: Assign artists…; deactivated: collapsed; totals row; the
  line under the table and the amounts note. Empty: "No gallerists yet" + Invite gallerist.
- **Money** = the lines' STORED cuts, counted only when the order is Done: `loadDoneCutLines`
  (`src/lib/galleristCut/doneLines.ts`) reuses `listArtistSales`' own `PAID` filter and pieces (now exported), so
  the rows are exactly /dashboard/sales' rows, then only lines that stored a cut. The year is the Done date (the
  line's payout, `paidOutAt`) in Europe/Madrid. Per currency, never added across. An artist moved away keeps a
  "past" row under the gallerist who earned the cuts ("now with …" / "now managed by you", Cut history and
  Impersonate only); someone no longer a gallerist at all (invite canceled after cuts) gets a muted group of their
  own, so the totals always add up.
- **Editing** (`CutEditing.tsx`, shared with the detail page): the % field with Save / Cancel (Enter / Escape),
  checked on Save only ("Enter a percentage from 0 to 100."); the blue example box at today's rates (open and
  limited, €200 artist price, `cutExample`); Save opens the confirm (before / after on a €200 open-edition print,
  the three lines, "Change to 25%" / "Set to 25%"). Saving the same % closes the field and writes nothing.
- **API** `PUT /api/admin/gallerist-cuts/[artistId]` `{ pct, was }` (`setArtistCut`): new permission
  `gallerist.cuts` (admin only; an admin viewing as a gallerist is refused); the artist must have an active or
  invited gallerist; `was` = the cut the admin saw, so a change made meanwhile is refused (409, "reload") instead of
  overwritten; one `GalleristCutChange` and one audit line (`artist.cut`, "Changed the cut", new filter group
  "Gallerist cuts": "Cut 20% → 25% · Gallerist Maria López").
- **Detail page:** each artist row has the cut (edited the same way, with the example under it) and "Cut {year}",
  what the gallerist got from them this year; its ⋮ gains Edit cut and Cut history.
- **Assign / Move / Managed by** dialogs: the line "The cut for these artists starts at no cut set. Set it in Team ›
  Gallerists." (not on Remove: no gallerist, no cut).
- **CSV** (client-side, `cutsToCsv`): Gallerist, status, Artist, Managed now, Cut %, Cut since, Prints, Commission,
  Gallerist got, You kept, Currency; one row per artist and currency.
- Deviations: the row menu's **Open artist** is **Impersonate** (there is no admin page per artist; the gallerist's
  page does the same). The history is a small dialog (Done) rather than a popover. The status filter defaults to
  All, as drawn (the G6 list defaulted to Active).
- Tests: `e2e/gallerist-cut-panel.spec.ts` (a gallerist, and the admin viewing as one, can't change a cut or open
  the panel; validation, history, audit, the `was` check, no cut for an artist The Art Room manages; the panel
  counts only Done lines by their stored cut and Done year, excludes reversed payouts and refunded orders, and keeps
  a moved artist's cuts with their gallerist). Run with the rest at the end (GC6). Checked in the browser: panel,
  editing, invalid, confirm, history, a real save, the detail page, the Assign dialog.

**GC3 · My cut / Gallerist cut on a sale (2026-12-04, `feat/gallerist-cut`).**
- **Order detail** (`getOrderDetail` now reads each line's stored cut, its gallerist and its statement lines):
  the Money panel shows, indented under Gallery cut, **My cut** and **Gallerist cut · {name}, {%}** with where it
  stands under it; cart orders list one gallerist line per cut line (and one My cut, the commission minus the cuts).
  Each item's money block gets **My cut** and **Gallerist cut, {%}** with the gallerist's name and the state. Only
  when a line has a cut; otherwise nothing changes ("Gallery cut is all yours").
- **States** (`orderCut`, `src/lib/galleristCut/cutState.ts`, pure): "Earned when the order is Done"; "Earned 18
  Nov · on Maria’s November statement" (the Done month in Europe/Madrid, with the year when it isn't this one);
  "… · paid 5 Dec" once a statement paid it (GC4); refunded before it was paid: €0.00, "Cancelled with the refund";
  after: "Taken back on Maria’s next statement" until the refund line is recorded, then "Taken back on Maria’s
  December statement". A reversed artist payout counts as a refund here.
- **Analytics:** one card above GA4's, from the orders: **Gallery commission, this year** ("You kept … ·
  gallerists …"), on the same rows as the panel (prints whose order was Done this year, by the payout's date in
  Europe/Madrid; per currency) (`loadCommissionYear`). Shown even when GA4 is unavailable.
- Not drawn and not built: the board's sub-lines under Artist cut ("Tomás Rivera · paid 18 Nov") and Gallery cut
  ("Commission 30% on the artist's price"): the order doesn't store the rate it was priced with, and the cents are
  rounded up to the euro, so a % read back from them could be wrong. Ask if wanted.
- Tests: `e2e/gallerist-cut-state.spec.ts` (each state's text and amounts, the Madrid month boundary, no lines
  without a cut). Run at GC6. Checked in the browser: an order with a Done cut (both blocks) and Analytics.

**GC5 · Gallerist › Sales (2026-12-04, `feat/gallerist-cut`).**
- **One ledger** for the gallerist's page and GC4's statements (`loadCutLedger`, `src/lib/galleristCut/ledger.ts`):
  a **cut** row for each line whose order is Done (the same rows as /dashboard/sales, with a stored cut), or already
  paid on a statement even if refunded since; a **refund** row (negative) for a paid cut refunded since (or its
  artist payout reversed); nothing for a refund before payment. Each row sits in a statement month (Europe/Madrid):
  the statement that paid it; else the month the order was Done (a cut) or the refund's month ("Refund issued").
  A month already paid takes nothing new: a late row moves to the next month without a paid statement. Explicit
  selects only; no buyer, sale price or artist's earnings.
- **Page** `/gallerist/sales` (`GalleristSales.tsx`; served only through `getGalleristView`: the gallerist's own
  cuts, or theirs for an admin viewing as them; anyone else goes to /dashboard): Sales, the sub as written (a
  shorter one on phones, as drawn), Year (with All years, as the studio's page) and Download CSV; cards Prints sold
  in {year} ("Of n of your artists"), You earned in {year} ("Your cut, before tax"), To be paid (every row not paid
  yet: "December so far, paid in early January"; early in a month, the month before too until it's paid); Artist
  filter and "n prints"; months by statement month with "n prints · amount" and **Paid 5 Dec** or "so far · to be
  paid in early January" / "to be paid in early December"; rows Delivered · Artwork (thumbnail, title, Print) ·
  Artist · Edition · Your cut · You earned; refund rows in red with "Print · refunded 9 Dec · taken off your
  December payment"; Total in {year}; the footnote, and "Your own artworks' sales are in My artist studio › Sales"
  only when the gallerist is an artist too. Phones: two cards (prints under You earned), each month one card, the
  phone footnote. Empty: "No prints sold yet" + the line as written.
- The rows show the **delivered** date but sit in the month the order was **Done** (about 14 days later), since
  that's the month the gallerist is paid for (decision 12): a print delivered on 25 Nov and Done on 9 Dec is in
  December.
- **CSV** (client-side): Delivered, Artwork, Artist, Edition type, Variant, Number, Edition size, Cut %, Earned,
  Currency, Statement month, Paid on; a refund is its own row with a negative amount. No buyer columns.
- **Menu:** Sales (Phosphor Receipt) after Exhibitions. **Home:** the sub "Your artists, their exhibitions and your
  sales." and the Sales card (the studio's card, now shared as `components/dashboard/ShortcutCard.tsx`): "Your cut on
  prints of your artists. Last print delivered on 18 November." + this year's amount, "n prints in 2026", See your
  sales →; before the first sale, the line only. A gallerist with no artists now sees it only if they have cuts.
- **Copy:** What gallerists can do gains "See your cut on every print of your artists sold in our shop, once the
  order is Done, and when you were paid." and "See buyers, sale prices or artists' earnings, or any other artist or
  gallerist." under Only The Art Room; `docs/gallerists/README.md` (ownership model) says the same.
- Deviation: the Paid tag has no check mark (the shared StatusPill draws icons filled, which reads as a square; the
  other green tags have none).
- Tests: `e2e/gallerist-cut-sales.spec.ts` (the ledger: Done month, paid stays paid, refund after payment in the
  refund's month, nothing for a refund before payment, a paid month taking nothing new, another gallerist's line
  not in theirs; the page: only their own artworks, no buyer, sale price or artist earnings in the HTML, refused to a
  non-gallerist; months, To be paid, refund line and CSV). Run at GC6. Checked in the browser: desktop, phone and
  Home, with a paid month, an open month and a refund after payment.

**GC4 · Payouts › Gallerists (2026-12-04, `feat/gallerist-cut`).**
- **Payouts** has the **Artists / Gallerists** switch (`PayoutsSwitch`; Gallerists is `?view=gallerists`, loaded
  on the server for an admin with `gallerist.cuts`, otherwise not found). Artists is the page as it was; both views
  share the new sub "Every payout released to an artist or a gallerist, …".
- **Statements** (`loadStatements`, `src/lib/galleristCut/statementList.ts`) come from the same ledger as the
  gallerist's Sales page (GC5), so the two never disagree: one per gallerist, closed month (a month closes on the
  1st) and currency; Prints (cut rows), Cuts (cuts minus refunds taken back), status **To pay** / **Paid {day}** with
  "SEPA · ref …". Two states the board doesn't draw: **Nothing to pay** (a month of 0 % cuts, €0.00) and **Refunds
  above cuts** · "Not payable yet" (a negative month, Q-GC4): neither has Mark paid. (Both replaced by the carry,
  see Q-GC4 + Q-GC5 below.)
- **The view:** amber callout "{n} {Month} statements are ready to pay: Maria López €104.70, …" (the month named
  only when they're all one month), Year (+ All years), Gallerist, All / To pay (n) / Paid, "n statements", rows
  Month · Gallerist (initials, name, email) · Prints · Cuts · Status · **Statement** · **Mark paid…**, Total in
  {year} (per currency), Export CSV (Month, Gallerist, Email, Prints, Cuts, Currency, Status, Paid on, Method,
  Reference, Invoice number). Empty: "No gallerist statements yet."
- **Statement** is a dialog, not a page or PDF: the month's lines with the gallerist's columns (Delivered, Artwork,
  Artist, Edition, Cut, Earned; a refund taken back in red), the total, how and when it was paid and who recorded
  it, and **Download CSV** (the gallerist's CSV columns).
- **Mark paid…** (dialog as drawn; "their commission", never "her"): Amount to pay, Method (SEPA transfer, Wise,
  PayPal, Other), Paid on (a native date field: `Input` now allows `type="date"`; today by default), Reference and
  the gallerist's invoice number (optional, 100 characters), the VAT line and the email line; checked on submit
  only. `POST /api/admin/gallerist-statements` (`markStatementPaid`, admin only, `gallerist.cuts`): refuses a month
  not over, a statement that changed since the dialog opened (the amount the admin saw), a total of €0.00 or less,
  and a second record (unique month and lines); writes the statement with exactly its lines (`cut`, and `refund`
  with the negative amount), the day at noon UTC, who recorded it; one audit line (**Marked a statement paid**,
  Gallerist cuts: "February 2024 statement · €22.00 · SEPA transfer · Ref … · Invoice …"); one email to the
  gallerist ("We paid your November statement: €104.70.", a link to their Sales page; skipped in e2e). Moves no
  money. The success bar says whether the email went out.
- Then the order page reads "· paid 4 Dec" (GC3) and the gallerist's month reads "Paid 4 Dec" (GC5), from the same
  statement lines.
- Tests: `e2e/gallerist-cut-statements.spec.ts` (a gallerist, and the admin viewing as one, can't open the view or
  mark paid; each refusal; the record, its lines and audit; once only; a refund after payment on the next statement;
  refunds above cuts not payable; the dialog's checks). Run at GC6. Checked in the browser: the view, the Statement
  dialog, Mark paid with a wrong day, a real Mark paid, the Artists view with the switch.

**GC6 · Checks (2026-12-04, `feat/gallerist-cut`).**
- Specs, all green on the dev database (port 3001, emails skipped), 51/51: `gallerist-cut-math` (rounding to the
  cent, 0 %, no cut set, open vs limited), `gallerist-cut-payment` (what each line stores at payment; a new % or a
  move leaves paid lines untouched), `gallerist-cut-panel` (only the admin changes a cut; the panel counts the
  stored cuts of Done orders only), `gallerist-cut-state` (the order page's states), `gallerist-cut-sales` (the
  ledger's which rows, refunds before and after a statement, a paid month taking nothing new; the gallerist's page
  holds only their own cuts and no buyer, sale price or artist earnings), `gallerist-cut-statements` (a gallerist,
  and the admin viewing as one, can't open the statements or mark one paid; Mark paid's refusals, lines, audit,
  once only; a refund on the next statement), plus `gallerist-management`, `gallerist-admin-view`,
  `gallerist-permissions`, `artist-sales` and `studio-shell` for the pages this branch touched.
- `tsc` (src, and the e2e specs with a temporary config: no new errors) and ESLint on `src`, `e2e` and `prisma`:
  clean.
- Fix from the run: the statements list moved to `statementList.ts`, so the spec can load it without Mark paid's
  session code (Playwright can't load next-auth).
- Not run: the full suite.

**Q-GC4 + Q-GC5 · Carry, Settle…, yearly prints (2026-12-04, `feat/gallerist-cut`).**
- **Q-GC4, owner's answer:** "Carry it into the next month. It will be rare and small: one refund in a quiet
  month. Asking a friend to send money back is awkward, so let it carry over by itself. Next month's statement
  starts with a line 'Carried from November −€12.00' and only becomes payable once its total is above zero. The
  gallerist sees the same line on their Sales page. The one exception is deactivating a gallerist with a negative
  balance. Then you settle it by hand, with a 'Settle…' action and a note. That's yours to decide case by case, not
  the app's."
- **Q-GC5, owner's answer:** "Keep it as built. The print really was sold and paid that month, and changing past
  months would make the statements you've already paid disagree with the page. The refund shows as its own
  negative row in the month it happened. The one change: the 'Prints sold in {year}' card should leave out refunded
  prints, so the yearly count isn't overstated. The month rows stay as they were."
- **One function for every month's state** (`monthStates`, `src/lib/galleristCut/monthStates.ts`, pure,
  client-safe), per gallerist and currency, months ascending: **paid** / **settled** (its own statement paid it),
  **to-pay** (closed, above zero), **carried** (closed at €0.00 or below; €0.00 carries too), **open** (the current
  month or later). A carried month's total goes on to the next month with rows; a carry left at the end lands on
  the current month. Each state has its rows, `carriedIn` (from, amount, the carried rows), `payRows` (the carried
  rows, then its own unpaid rows), the total with the carry, `paidAt`, `carriedTo`. The gallerist's Sales page,
  Payouts › Gallerists (`loadStatements`) and Mark paid on the server all read it. Paid rows follow the statement
  that paid them, so a month's history never changes once paid (not even when a later Settle… takes in an older
  month); unpaid rows follow the live carry.
- **Ledger placement:** a row's display month is the first month from its own (Done month for a cut, refund month
  for a refund) that has no paid statement, or whose statement paid this row. So rows carried into a later
  statement still show under their own month. Each entry gains `refunded` (its line was refunded since) and `paid`
  (`{ year, month, paidAt, settled }` of the statement that paid it; it replaces `statement`). The gallerist's rows
  carry the same `paid` in place of `paidAt`: no line, statement or gallerist ids.
- **Mark paid** pays exactly that month's `payRows`: its own unpaid rows plus the carried chain; never an earlier
  month still To pay. Refused unless the month is To pay; the amount check stays.
- **Gallerist › Sales:** a month that took in a carry starts with a **Carried from November** row (red when
  negative; "Carried from December 2025" when the year differs), and its amount is its total with the carry. A
  carried month's header says "carried to December"; an open month below zero says "comes off your next cuts", never
  "to be paid" (so does the To be paid card); a refund row says which payment it comes off
  (where its month went). A month holding only a carry (the current one) is listed too. "Total in {year}" and You
  earned stay the sum of the real rows. **To be paid** = the totals of the months To pay and the open one. With
  the Artist filter on: no carry rows, and a month's amount is the sum of the rows shown; statuses always come from
  all the rows. The gallerist's CSV stays real rows only.
- **Payouts › Gallerists:** statuses To pay / Paid {day} / **Settled {day}** (gray, the note's start under it) /
  **Carried to December** (gray, with "Refunds above cuts" or "Nothing to pay" under it) / Open (only for a
  deactivated gallerist: "Closes on 1 January"). The Statement dialog and its CSV start with the carry line, so the
  CSV adds up to the statement's total; Mark paid's line mentions the carry. The totals row leaves carried months
  out (their amount is in the month they carried into). Filter To pay = a month to pay or a balance to settle;
  Paid = paid or settled.
- **Settle…** (`SettleModal`; `POST /api/admin/gallerist-statements/settle`, `settleBalance` in
  `src/lib/galleristCut/settle.ts`; admin only, `gallerist.cuts`): only for a **deactivated** gallerist whose
  unpaid balance in a currency is below zero. A deactivated gallerist's open month is listed, and Settle… sits on
  their latest row. The dialog: the balance, Settled on (a day up to today), a required Note (500 characters at
  most), checked on submit and on the server (`checkSettle`). The server checks the status, the balance and the
  amount the admin saw, then writes a `GalleristStatement` with method `settled` and the note in `reference` (no
  schema change; see Q-GC6), in the latest display month of the unpaid rows, with every unpaid row as its lines;
  one audit line **Settled a balance** (`gallerist.balance-settled`, Gallerist cuts: "September 2024 statement ·
  −€3.00 · “note”"). No email, no money moves.
- **Deactivate gallerist…** (panel and detail page): when their unpaid balance is negative, one more line:
  "{First}'s cut balance is −€12.00 (a refund after they were paid). Settle it by hand in Payouts › Gallerists."
  (`CutGroup.unpaid`, from the ledger.)
- **Q-GC5:** the **Prints sold in {year}** card and its "Of n of your artists" leave out cut rows whose line was
  refunded since (`soldPrints`, `saleArtistCount`); so does the gallerist Home card's "n prints in {year}", so the
  two counts agree. Month headers and the statements' Prints are unchanged.
- Tests: `e2e/gallerist-cut-sales.spec.ts` (the ledger's `paid` and `refunded`; a negative month carries, the next
  month starts with the carry, the year in the label, €0.00 carries, the carry lands on the current month, the
  Artist filter; the yearly prints count without refunded prints) and `e2e/gallerist-cut-statements.spec.ts` (a
  negative month carries; the next month is payable only above zero and its Mark paid lines include the carried
  refund; an earlier To pay month isn't swept in; after payment the carried rows still show under their own month;
  Settle… refused for the gallerist, an active gallerist, a changed amount, no note, a long note, a future day,
  and accepted for a deactivated one: statement, lines, audit, no email; history unchanged after it).

**The cut switch (2026-12-07, `feat/gallerist-cut`).**
- **Owner's request:** "Not all gallerists will take a cut from their artists. They will handle that between them. So I
  need the option to enable or disable the cut for a gallerist. If disabled, you will completely hide from the
  gallerist dashboard any sales related elements." Only the admin sees the switch, and it can be turned on or off at
  any time.
- **Schema** (owner OK, applied on dev 2026-12-07; **prod: not yet**): `User.galleristCutEnabled`, default false. Every
  gallerist starts with the cut **off**, the existing ones too. Cancel invite sets it back to off.
- **The switch** (`CutSwitch`, "Cut on" / "Cut off"): on each active or invited gallerist's row in Team › Gallerists, and
  a **Gallerist cut** panel on their page. One click, no confirm. `PUT /api/admin/gallerists/[id]/cut` (`setCutEnabled`,
  `gallerist.cuts`: admin only); one audit line **Turned the cut on or off** ("Cut on" / "Cut off").
- **Off, for the admin:** prints paid meanwhile store no cut (`cutFor`); the panel and the CSV read 0%, with nothing to
  edit and no amber "No cut set"; Assign / Move say nothing about the cut; a cut change is refused. Each artist's %
  stays stored and is back once it's on.
- **Off, for the gallerist:** no Sales in the menu, no Sales card or "your sales" on Home, `/gallerist/sales` goes to
  Home, and What gallerists can do says nothing about sales. Their own artworks' sales (My artist studio › Sales)
  stay: those are theirs as an artist.
- **Cuts already stored stay theirs:** Payouts › Gallerists keeps listing and paying them; the paid email goes out
  without the link to Sales.
- Tests: `e2e/gallerist-cut-switch.spec.ts`, and `cutFor` in `e2e/gallerist-cut-math.spec.ts`.
