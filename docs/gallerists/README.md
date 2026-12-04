# Gallerists, production control & unique-piece sales

Spec agreed with Eduardo on 2026-12-01. Target location in repo: `docs/gallerists/README.md`.

The Art Room stays under one owner. Gallerists (trusted collaborators who bring their own artists) can curate and prepare exhibitions, but **the admin always has the last word**: publishing, production (3D optimization, light baking), high-res originals and printing stay admin-only.

Build in this order: **G1 → G2 → G3 → G4 → G5 → G6**. Stop and ask before any database migration. Work on a new branch `feat/gallerists` from `develop`.

**Status: approved by the owner 2026-12-01 as a first approach, ready to build G1–G6.** Expect it to change often as
gallerists start using it: keep the rules easy to change (one permissions module, one list of stages, no copies of the
same check in several places).

## Designs

In `designs/` (copies; the source of truth is the canvas
https://claude.ai/code/artifact/1edb50de-af5e-4de6-9962-ed69272cd404). Same format as `docs/admin-redesign/designs/`:
read the source as the visual spec, build with the existing React + SCSS components, don't copy markup. Start with
`Main.dc.html` (stage flow, stage chip colours, index).

| File | What it shows | Step |
|---|---|---|
| `gallerist-home.dc.html` | Gallerist home: own artist card ("You") + managed artists, exhibitions with stage chips and the admin note, role switch | G1, G2 |
| `gallerist-home-empty.dc.html` | New gallerist with no managed artists yet | G1 |
| `gallerist-impersonating.dc.html` | Gallerist viewing as one of her artists (existing impersonation card) | G1 |
| `gallerist-home-phone.dc.html`, `exhibition-status-phone.dc.html` | Phone: home, one exhibition's status | G1, G2 |
| `permissions.dc.html` | "What gallerists can do" page (gallerist menu foot) | G1 |
| `audit-log.dc.html` | Admin › Team › Audit log | G1 |
| `exhibitions-admin.dc.html`, `exhibitions-gallerist.dc.html` | Exhibitions lists with the Stage column / chips; gallerist ⋮ menu | G2 |
| `review-submit.dc.html`, `review-submitted.dc.html` | Gallerist: Submit for review + confirm; locked read-only view | G2 |
| `review-admin.dc.html` | Admin review panel: Approve for production / Send back to draft (note required) | G2 |
| `production-gallerist.dc.html`, `production-admin.dc.html` | "Waiting for production" vs admin checklist + Publish | G2, G4 |
| `lock-readonly.dc.html`, `lock-states.dc.html` | Lock banner, presence badge, Take over, after takeover, stale save, Active now | G3 |
| `objects-optimization.dc.html` | Raw scans "Needs optimization", admin upload of the optimized GLB, 3D editor list | G4 |
| `originals-artwork.dc.html`, `originals-states.dc.html`, `originals-upload-page.dc.html` | One upload (decision 7): the Artwork image panel with the Original received card (no download for non-admins), admin download and the order page's download (logged), one-time upload link + its page | G5 |
| `admin-gallerists.dc.html`, `admin-gallerist-detail.dc.html`, `admin-gallerist-dialogs.dc.html` | Admin › Team › Gallerists, detail with bulk move/remove, Add user with Managed by, Assign, Remove, Invite, Deactivate | G6 |

## Owner's decisions from the design round (2026-12-01)

These complete G1–G6. Where a board and this list disagree, this list wins; ask if unsure.

1. **What a gallerist sees:** only herself (her own artist account, shown first and marked "You") and the artists with
   `managed_by = her`. Nothing else: no other artist, gallerist, exhibition, sale or buyer. Enforced server-side.
2. **No deleting artists, ever**, not even one she created. No delete control anywhere in her UI; the API refuses it.
3. **No publishing to visitors, ever:** a gallerist can't publish or unpublish any exhibition (also not while
   impersonating one of her artists, and not her own artist exhibitions through the gallerist role), and can't create
   or share preview links for visitors. Her exhibition ⋮ menu is exactly: Exhibition settings, Edit 3D space, Preview
   3D room (signed-in only), Submit for review. Only the admin publishes.
4. **Admin adds artists and assigns them later:** Admin › Users › Add user gets a **Managed by** field (only for Type
   Artist), default *The Art Room (you)*. Assign later from the gallerist page (**Assign artists…**, lists only
   admin-managed artists) or the artist page (**Managed by** picker). The gallerist sees a new artist marked
   "New · from Eduardo".
5. **Admin removes an artist from a gallerist at any time:** from the artist row ⋮ (**Remove from Maria…**), the bulk
   bar, or by setting Managed by back to *The Art Room (you)*. One confirm dialog (dark button, not red): access ends
   now, her locks on that artist are released, exhibitions keep their stage, the gallerist gets an email, logged.
6. **First-approach defaults for the open points** (change later if the owner says so):
   - The review stage is a **new field**, separate from today's exhibition status (current / past / draft).
   - Submitted and In production lock the exhibition for the gallerist **and** the artist; only the admin edits.
   - The admin can publish from In production or Ready (he has the last word); "Mark ready" is optional.
   - A gallerist can't delete exhibitions either (no item in her menu).
   - The artist is not notified when assigned to or removed from a gallerist.
   - Lock: heartbeat 15 s, expires after 10 min without one; "online" = a heartbeat in the last 2 min.
   - Original download link: signed, 5 minutes, logged before it's issued. Upload link: one file, one use, 7 days;
     a new link cancels the previous one.
   - After a takeover, the gallerist's unsaved changes are kept in the browser (localStorage) on that device only.
   - The admin's **Download raw scan** (3D objects) is logged like an original download.
   - Admin menu: new **Team** section with Gallerists and Audit log.
   - Invite gallerist offers to link an existing artist account with the same email.
7. **G5 is one upload, not two** (2026-12-02, Claude Code's recommendation, boards updated to match; the owner
   can still ask for two uploads later). The artwork image stays a single upload of the master, as today: the server
   makes the web image from it and print sizes come from its dimensions. What changes is only where the master lives
   and who can get it:
   - New masters go to the private bucket. Existing masters keep working where they are; a script to move them
     comes later (until then their address is never sent to anyone but an admin, as already built).
   - The artwork editor shows the **Original received** card to everyone (file name, px, size, who uploaded it,
     date). Only the admin gets **Download original** (signed, 5 minutes, logged before it's issued).
   - The order page's **Open original** becomes the same logged **Download original**.
   - The one-time **upload link** lets an artist upload the image without logging in (no separate "original" upload).
   - **Before G5 is released on an environment**, its private bucket needs the CORS rule (PUT from the site's
     origins, as on the public bucket): without it every new image upload there fails. Owner's task in Cloudflare,
     dev and prod.

---

## G1. Gallerist role & permissions

New role: `gallerist`. A gallerist is usually also an artist, so a gallerist user keeps their own artist account and dashboard, plus a gallerist dashboard.

### Ownership model
- Artists **always belong to The Art Room**, never to a gallerist.
- Each artist has a nullable `managed_by` (gallerist user id). `null` = managed by admin.
- A gallerist only sees artists where `managed_by = self`, plus their own artist account. Nothing else: no other artists, exhibitions, sales, buyers or gallerists.
  Since docs/gallerist-cut GC5 (2026-12-04): also **their own cuts** on their artists' prints (Gallerist › Sales):
  delivered date, artwork, artist, edition, % and cut. Still no sales, buyers, sale prices or artists' earnings.
- Scoping must be enforced **server-side** (queries + API guards), not just hidden in the UI.

### Permission matrix

| Action | Admin | Gallerist (own artists only) | Artist |
|---|---|---|---|
| Create artist | ✅ | ✅ (auto `managed_by = self`) | ❌ |
| Update artist profile | ✅ | ✅ | own |
| Delete artist | ✅ | ❌ | ❌ |
| Create / edit artworks | ✅ | ✅ | own |
| Create / edit exhibitions (curation, layout, texts) | ✅ | ✅ | own |
| Submit exhibition for review | ✅ | ✅ | — |
| **Publish / unpublish exhibition** | ✅ | ❌ | ❌ |
| 3D scan optimization, light baking (G4) | ✅ | ❌ | ❌ |
| Download high-res originals (G5) | ✅ (logged) | ❌ | ❌ |
| Order prints | ✅ | ❌ | ❌ |
| Impersonate | anyone, incl. gallerists | own artists only | ❌ |
| Reassign artists between gallerists | ✅ | ❌ | ❌ |
| Manage gallerists (create, deactivate) | ✅ | ❌ | ❌ |

- Impersonation is one-way: a gallerist can never impersonate the admin, another gallerist, or an artist outside their list.
- When the admin impersonates a gallerist, they see exactly what the gallerist sees, and can impersonate any artist that gallerist can.

### Audit log
Every create/update/delete, submit, publish, impersonation start/end, takeover, reassignment and original download is logged: who (real user + impersonated user if any), what, when. Admin-only view.

## G2. Exhibition status flow

`draft` → `submitted` → `in_production` → `ready` → `published` (and `unpublished`)

- Gallerist works in `draft`, then clicks **Submit for review**.
- Once `submitted`, the exhibition is **locked for gallerist edits**. Admin can either **send back to draft** (with a note) or move it to `in_production`.
- `in_production`: admin-only stage for scan optimization and light baking (G4).
- Only admin can move to `published`.
- Gallerist sees the status of each exhibition and any admin notes.

## G3. Editing locks, presence & takeover

Goal: admin and gallerist never overwrite each other's changes, and admin always knows who's working.

- Opening an artist, artwork or exhibition for editing **acquires a lock** on that record (record type + id, holder, acquired_at, last_heartbeat).
- The client sends a **heartbeat every ~15 s** while the editor is open.
- Others opening the record see **"<Name> is editing"** and get read-only mode.
- Lock **expires automatically after 10 min without a heartbeat** (covers "forgot to log out" / closed laptop). Value configurable.
- Admin sees **who is online** and which records they're editing (simple "active now" list in the admin dashboard).
- Admin has a **Take over** button on any locked record: the lock transfers to admin, the other user's editor switches to read-only with a notice ("Eduardo took over editing"). Unsaved changes on their side are kept locally in a draft so nothing is silently lost, but are not saved to the record.
- Gallerists cannot take over from admin.
- Saves also check a record version (optimistic concurrency) as a safety net; a stale save is rejected with a clear message.

## G4. Production stage (admin only)

Technical finishing that needs Eduardo's own machine and scripts:
- **3D scanned objects** (e.g. sculptures) uploaded by artists/gallerists are stored as raw uploads and flagged *needs optimization*. They are **not placed in the 3D room** until the admin runs the optimization scripts and uploads the optimized version.
- **Light baking** in the browser is an admin-only action, available only in `in_production`.
- Gallerists see these steps as status only ("Waiting for production").

## G5. High-resolution originals

Originals are used only for printing. Legal responsibility sits with The Art Room, so the admin must always hold the masters.

- Originals upload **directly to a private Cloudflare R2 bucket** (presigned upload URLs). Storage only.
- **Never served anywhere on the website**, never used to generate public assets. Public images, previews and the 3D textures come from separately generated lower-res derivatives.
- Gallerists and artists can **upload** originals and see that one was received (filename, dimensions, size, date, a low-res thumbnail). They **can never download** them.
- Preferred flow: the **artist uploads directly** (own login or a one-time upload link), so originals don't need to pass through the gallerist.
- Only admin can generate a download link: short-lived, signed, and **logged** in the audit log.
- Eduardo also keeps a local folder per artist (outside the app). R2 is the backup copy.

## G6. Gallerist management & reassignment

- Admin can create gallerists and **assign or reassign any artist** to a gallerist or back to admin, one at a time or in bulk.
- **Deactivate gallerist** (one action, with confirmation):
  1. Revoke access immediately and end all their sessions and impersonations.
  2. Release all their locks.
  3. Reassign all their managed artists to admin (`managed_by = null`).
  4. Their exhibitions stay as they are (drafts remain drafts; nothing published is unpublished).
  5. Nothing is deleted; history and audit log remain.
- Their own artist account (if any) stays as a normal artist unless the admin also disables it.

---

## G7. Unique pieces: sales flow (next phase, after G1–G6)

> **Not approved to build.** This changes `docs/unique-sales/README.md` (approved 2026-11-23), which says unique pieces sell by Inquire only, with no checkout. G7 is today's brainstorm for adding a reservation checkout under a price cap. Before building it, the owner must decide how it merges into the unique-sales spec. Don't change unique-sales code for G7 until then.

### Checkout vs. inquiry
- Each unique piece shows **Buy** or **Inquire** depending on price:
  - Price ≤ `UNIQUE_CHECKOUT_MAX` (configurable, start at **€2,000**) → reservation checkout (below).
  - Above it → **Inquire** button only; the sale is handled personally (identity check, bank transfer, shipping).
  - Admin can force *Inquire only* on any piece regardless of price.
- Reason: higher-value sales need buyer verification. EU/Spanish anti-money-laundering rules require identifying buyers of art from **€10,000**; confirm exact obligations with the gestor. The cap must always stay well below that.

### Reservation checkout (authorize, don't charge)
Artists may sell the same piece elsewhere, so availability must be confirmed before charging.

1. Buyer clicks **Buy**. Copy: *"Unique work: we'll confirm availability and shipping within 48 hours. Your card is only charged once confirmed."*
2. Stripe PaymentIntent with **manual capture** (authorization hold) for the artwork price. Note: card holds expire after about 7 days; check Stripe's current limit.
3. Piece is marked **Reserved** on the site (not purchasable by others).
4. Artist gets an immediate **"Is this still available?"** request (email with confirm / already sold).
5. Admin requests a **white-glove shipping quote** for the exact route (artist location → buyer address).
6. Outcomes:
   - **Available + shipping known** → admin approves the final total. *Decision for Eduardo:* either (a) capture the artwork amount and send a separate payment link for shipping, or (b) cancel the hold and send one payment link for the full total. (b) is simpler for accounting but risks the buyer not paying the second step.
   - **Already sold** → cancel the hold (nothing charged), apologize, and offer similar works by the same artist.
   - **No answer within 48 h** → admin decides; hold is cancelled before it expires.
7. On paid → piece marked **Sold**, removed from sale everywhere in the app.

### Shipping coverage
- Admin maintains a **list of countries the white-glove service covers**. Buyers outside it see **Inquire** instead of Buy.
- Shipping is never included in the displayed price for unique pieces; it's quoted during confirmation.

### Keeping availability fresh
- Monthly **"still available?"** email to artists for each unique piece on sale; pieces not confirmed within N days are hidden automatically until reconfirmed.
- Optional per piece: artist agrees to **exclusivity** while listed with a Buy button.

---

## Non-code: agreements (for Eduardo, not for the build)
- **Gallerist agreement:** artists contract with The Art Room, not the gallerist; admin has final say on publishing and can reassign artists or end the collaboration at any time; originals are only sent through the platform and the gallerist must not keep, share or use copies; only The Art Room orders prints.
- **Artist agreement:** originals are uploaded directly into the platform; The Art Room holds the masters and is the only party that produces official prints (signed certificate + edition number).
- Not legal advice; have a lawyer/gestor review both.

## Placeholders to fill
- `[UNIQUE_CHECKOUT_MAX]` (proposed €2,000)
- `[LOCK_TIMEOUT]` (proposed 10 min)
- `[White-glove provider + covered countries]`
- Decision on G7 step 6, option (a) or (b)

---

## Build notes for Claude Code

- Branch `feat/gallerists` from `develop`. One step (G1…G6) per commit or PR, in order. **Stop and ask the owner
  before every database migration** (G1 role + `managed_by` + audit log, G2 stage, G3 locks, G5 originals, G6 invites
  will each need one): show the schema change first.
- Permissions live in one place (a single module with the matrix above + the decisions list) and are checked in
  queries and API routes, not only hidden in the UI. Tests per step: a gallerist can't read or change an artist she
  doesn't manage (direct API calls), can't publish, can't create preview links, can't delete an artist, can't download
  an original; scoping still holds while she impersonates.
- Reuse the admin and artist-studio shells and components (`docs/admin-redesign/components.md`), Phosphor icons,
  existing badge colours. Per step: type check, lint, unit tests of what you touched, a look in the browser at desktop
  and 390 px. One full E2E run at the end.
- Write a "Built" note per step below. Open points go in **Questions** below; pick the most conservative option
  meanwhile. Don't touch G7 or `docs/unique-sales/`.

## Built

**G1 · Gallerist role & permissions (2026-12-01, `feat/gallerists`).**
- Schema (owner OK 2026-12-01): `User.galleristStatus` (`invited | active | deactivated`, G1 writes
  only `active`), `galleristSince`, `managedById` (self-relation, `SetNull`), `managedSince`,
  `managedAssignedById`; `AuditEvent` (append-only, no FKs).
- **One permissions module:** `src/lib/gallerists/permissions.ts` (the matrix as `PERMISSIONS`, `roleOf`,
  `canImpersonate`, `galleristArtistsWhere`, `canWorkOnArtist`, payouts/sales rules, `homePathFor`), with
  `actor.ts` (server: `getActor`, `requirePermission`, `getGalleristView`, `seesOwnerView`,
  `withoutPreviewToken`, `withoutOriginalLocation`). A role always comes from the real signed-in person,
  never from the account viewed as (except an admin viewing as a gallerist, who is her: see below).
- **How she works on her artists:** by viewing as them (impersonation), which `canImpersonate` allows only
  for artists with `managedById = her`, re-checked on every request (a reassignment ends it at once).
  The studio's own checks then apply. Gallerist role is a role on the account, not a `userType`: her own
  artist account stays an ordinary artist.
- **Refused server-side for a gallerist, also while viewing as an artist:** publish / unpublish / room /
  "Update exhibition" and preview links (`PUT /api/exhibitions/[id]`), deleting an artist (superAdmin
  only, plus `artist.delete`), deleting an exhibition or an artwork, Stripe payouts actions, Print sales,
  the audit log. Never sent to her: the preview token, an original's address (every artwork reply and the
  upload replies; for every non-admin, not only gallerists).
- **The old "same user or admin" checks** (exhibition and artwork reads, uploads, artwork media, the 3D
  editor and the artwork editors) now ask `seesOwnerView` / `sessionSeesOwnerView`: the owner, whoever
  views as them, or an admin.
- **Gallerist pages** `/gallerist` (Home, empty state), `/gallerist/artists`, `/gallerist/exhibitions`
  (`?artist=` = one artist's), `/gallerist/permissions`: the studio's light shell with the role switch
  "Gallerist | My artist studio" (also at the top of her own studio menu). Data from
  `loadGalleristOverview` (also `GET /api/gallerist/overview`). Add artist = the admin's Add user dialog,
  `variant="gallerist"` (artist only, managed by her, no password shown to her). New exhibition = choose
  the artist, then the studio's own New exhibition dialog as that artist (`/dashboard?new=exhibition`).
  Exhibition settings / Edit 3D space / Preview 3D room open the studio or the room as the artist.
- **Login** lands a gallerist on `/gallerist` (`homePathFor`).
- **Audit log:** `recordAudit` (`src/lib/gallerists/audit.ts`, actions in `auditCatalog.ts`): impersonation
  start / end, artist create / update / delete, artwork create / update / upload / delete, exhibition create
  / update / delete / 3D room changes, publish / unpublish / publish changes / room / preview link.
  Repeated saves of one record by one person are one event per 10 minutes. Admin › **Team › Audit log**
  (`/admin/audit-log`): filters Who / Action group / Record / When / search / Only impersonated, 25 a page,
  "Ended HH:MM" under an impersonation, Export CSV (`/api/admin/audit/export`, UTF-8 BOM).
- Studio: the impersonation card says "You're signed in as Maria (gallerist). Changes save to Lucía's
  account." and Stop returns her to `/gallerist`; no Sales item and no artwork Delete for a gallerist;
  the studio message email names "their gallerist" instead of "an admin".
- **An artist's own profile (Q-G13, 2026-12-03):** `artist.update` now includes an artist, for their own
  account only, with a gallerist's limits (`PROFILE_TEXT_FIELDS`, formerly `GALLERIST_PROFILE_FIELDS`):
  first and last name, handle and biography. A change to email, publishing, featuring or role is refused
  ("Only The Art Room can change this. Write to us if it needs changing."); another artist's profile is
  refused. Photo and signature were already theirs. Before, every artist's own profile save in the studio
  was refused (admin-only since before G1), so this changes the live site for every artist. Checked on
  dev: the API by field, and the studio form's Save as an artist.
- **The admin viewing as a gallerist, 100% (owner, 2026-12-04):** before, Impersonate showed her pages,
  but View as one of her artists made the admin a plain admin in that studio (Sales, delete, publish…),
  her own-studio buttons ended the impersonation (her New exhibition went to the admin's account), and
  Add artist made an artist that wasn't hers. Now the session IS her: `readImpersonation` swaps
  `session.user` for the gallerist and keeps the admin in `session.admin`, so every check in the app
  (the permission module and every older `session.user` check) treats the admin exactly as her. One
  level further, as her, to her artists only (cookie `admin:gallerist:artist`, re-checked on every
  read; an artist taken from her drops that level only), with her limits there too. The real person
  (`Actor.person`) is still the admin for the audit log ("as Lucía Ferrer via Maria …"), edit locks,
  Active now, the review trail, upload links and the studio message's sender. Stop steps back one
  level (`DELETE …?only=artist`: her artist → her pages; her card's Stop → the admin). An admin page
  opened meanwhile waits behind the loading bar, ends the view (visible tab only) and reloads as the
  admin; the proxy admits `/admin` on the real person. Her password can't be changed while viewing as
  her (403). Admin › Users › Impersonate lands a gallerist on `/gallerist`.
- Tests: `e2e/gallerist-permissions.spec.ts` (API only, throwaway fixtures); the admin viewing as a
  gallerist: `e2e/gallerist-admin-view.spec.ts` (API + one browser walk).
- Deviations: copy says "The Art Room" where the boards say "Eduardo" (no hardcoded names). No
  "New · from …" tag on the gallerist's artist cards (removed by the owner, 2026-12-04; only the admin's
  page of that gallerist still tags a recent assignment "New"). No card of their own under My artists (the
  board's "You" card with Open my studio; removed by the owner, 2026-12-04: their own studio is the "My
  artist studio" switch), and no note under the cards. No city line on artist cards (no such field).
  The exhibition page fields of `review-submit.dc.html` are edited in the studio as the artist (see Q-G1).
  "Open" on an artist card opens that artist's exhibitions in the gallerist pages (no artist detail board).

**G2 · Exhibition status flow (2026-12-01).**
- Schema (owner OK 2026-12-01): `ExhibitionStage` (`draft | submitted | in_production | ready`),
  `Exhibition.stage` (default draft), `stageChangedAt`; `ExhibitionStageEvent` (kind, stage after, by, note).
- **One stages module** `src/lib/gallerists/stages.ts`: the stages and their chips, `displayStage` ("Published"
  = on the site and back at draft; not a stored stage), `LOCKED_STAGES`, the moves (`STAGE_MOVES`: from, to,
  permission, note). Moves: `POST /api/exhibitions/[id]/stage { move, note }` (submit: gallerist for her
  artist or admin; approve / send-back with a required note / ready / back-to-production: admin). An
  artist without a gallerist can't submit; their flow is today's.
- **Publishing ends the round:** `PUT /api/exhibitions/[id]` with `published: true` (or "Update exhibition"
  on a live show) moves the stage back to draft and writes a `publish` event.
- **Locks (server):** submitted, in production and ready are read-only for everyone but an admin, whoever they
  view as: exhibition PUT (owner edits) and DELETE, sections, guides, images, placements, and the artwork
  editor's exhibition picker answer 409 with one message (`lockedExhibitionError`).
- **Gallerist:** stage chips and lines in her lists ("Sent back by … · 30 Nov", "Submitted 28 Nov · waiting
  for review", "Waiting for production…", "Ready. The Art Room will publish it soon", "Published 12 Nov"), the
  admin's note under a sent-back row and as a callout on Home, Exhibitions tabs (All / Drafts / With The Art
  Room / Published) and "What the stages mean"; Edit + ⋮ (settings, Edit 3D space, Preview 3D room, Submit
  for review…) on drafts, View on the rest. Status page `/gallerist/exhibitions/[id]`: Review (checks +
  Submit for review with an optional message) or, locked, the trail and the notes; name, address, featured
  image and short description read-only ("Exhibition settings" opens the studio as the artist).
- **Admin:** Exhibitions list gets Gallerist and Stage columns, tabs (All / To review / In production /
  Ready / Drafts), a gallerist filter, "Review and production" in ⋮, and a "to review" badge on the menu
  item. `/admin/exhibitions/[id]`: Review (Approve for production / Send back to draft), Production checklist
  (approved, 3D objects, bake, final check; Mark ready, Publish, Send back), Ready (Publish, Back to
  production), the trail and the notes; Impersonate the gallerist.
- **Studio:** a locked exhibition shows its stage on Home and a notice on its settings page.
- Audit: submit, approve, send back (with the note), ready, back to production.
- Tests: `e2e/gallerist-review.spec.ts` (API); fixtures shared in `e2e/gallerist-helpers.ts`.
- The 3D editor's read-only mode for a locked exhibition came with G3 (below).

**G3 · Editing locks, presence & takeover (2026-12-01).**
- Schema (owner OK 2026-12-01): `EditLock` (one row per record: holder, whom they view as, acquired,
  heartbeat, `takenFromId`; unique on record type + id; no FKs), `User.lastSeenAt`, `editVersion` on
  User, Artwork and Exhibition.
- **One locks module:** `src/lib/gallerists/locks.ts` (timings: heartbeat 15 s, free after 10 min, online =
  2 min, presence every 60 s; reply shapes; wording) and `editLocks.ts` (server: who may lock a record =
  the owner's view; acquire = heartbeat; peek; release; take over; `editLockError`; `exhibitionWriteError`
  = G2's stage lock + the editing lock; the version check). Two new rows in the matrix: `lock.take-over`
  and `presence.view`, admin only.
- **API:** `POST /api/locks { recordType, recordId, action }` (acquire | peek | release | take-over; 404 for
  a record she can't edit), `GET /api/locks?type=&ids=` (the list badges, scoped like her lists),
  `POST /api/presence`, `GET /api/admin/active-now`.
- **Held server-side:** while someone else holds a live lock, every save of that record is refused (409,
  code `editing`): exhibition PUT (content, not publishing) and DELETE, sections, guides, image, placements;
  artwork PUT, image, video, sound, the upload routes, and an artwork save that changes which exhibitions
  it's in; profile PUT, picture, signature. So after a takeover the previous holder can't save over you.
- **Version check:** the three form saves (exhibition settings name + texts, the artwork editor, the
  profile) send the `editVersion` they loaded; a stale one is refused (409, code `stale`) both before and
  in the write itself. The 3D tools and background writes don't take part.
- **Editors** (`src/components/gallerist/locks`, `useGuardedEditor`): Exhibition settings, the artwork
  editor and the profile take the lock on open, keep it, and let go on close (also by beacon). Someone
  else's: the amber banner ("Maria López is editing this exhibition (since 10:52, active 20 seconds ago).
  You're in read-only mode…" with Take over for an admin; "Eduardo is editing this exhibition. You can look
  around…" otherwise), every field, uploader, drop zone and drag handle off (`ReadOnlyScope`), and the save
  bar says "Read-only while Maria is editing". Free again: "Maria has finished. Start editing" (reloads the
  record). After a takeover: "Eduardo took over editing", unsaved fields kept on the device
  (`localStorage`), View my draft (Copy text, Discard draft), and Apply my draft once editable again.
  A stale save: "This was changed by someone else…" with Open latest version / Keep mine as a draft.
- **3D editor:** read-only = the editor isn't mounted; a card says who is editing (or that it's with The
  Art Room for its stage), with View 3D room, Exhibition settings and, for an admin, Take over (which loads
  the editor fresh).
- **Lists:** "Maria is editing" badges on the gallerist's artist cards and exhibition rows, the admin's
  Exhibitions list, the studio's Home and artwork library (never on your own lock).
- **Admin dashboard:** Active now under "Needs your attention": who was here in the last 10 minutes (green
  dot = online), what each is editing, "as Lucía Ferrer · Impersonating", Take over (then opens the
  editor), a Who filter. "Nobody else is online." when empty.
- Audit: `lock.takeover` (from whom, as whom).
- G1 fixes found here: the exhibition PUT's reply carried the preview token (now stripped for a
  gallerist, as the GET); her artist's profile save was refused because the form always sends the email
  (now only a changed field she may not touch is refused).
- Found by the full E2E run (2026-12-03): in the artwork editor and the profile, Save pressed before the
  lock's first answer (the editor's first half second or so) did nothing, without a word. The fields
  still stay read-only until that answer, but a Save pressed then now goes to the server, which refuses
  it over someone else's lock (`saveBlocked` in `useGuardedEditor`). Exhibition settings was fine: its
  Save is off until then.
- **The 3D editor's artwork window (Q-G12, lock-states §7, 2026-12-03):** the same `useGuardedEditor` as
  the studio's artwork editor. It takes the artwork's lock on open, keeps it with the same heartbeat and
  lets go on close. Someone else's lock: the banner in the window's shorter wording ("Maria López is
  editing this artwork. You're in read-only mode here." with Take over for an admin; "Eduardo is editing
  this artwork. You can look; editing opens again when Eduardo is done." otherwise), the whole form
  read-only (image, details, sound), and "Read-only" in place of Cancel, with Save off. Its
  saves carry the version and count as a new one, like the full editor's. A stale one is refused with
  the same notice, and the window scrolls up to it (Save is at the bottom). After a takeover the
  unsaved text is kept as the on-device draft, as in the full editor; the draft logic is now shared by
  both (`ArtworkEditForm/draft.ts`). The window has a dialog layer of its own (`AdminDialogProvider`),
  since the 3D editor has no admin shell, for Take over's confirm.
- Tests: `e2e/gallerist-locks.spec.ts` (API).
- Deviations: "Eduardo's" pronouns on the boards ("as soon as he's done", "Her editor…") are names instead
  ("as soon as Eduardo is done", "Maria's editor…"). The 3D editor shows a card instead of disabled tools
  (Q-G10). The Who filter is by role, not by gallerist (Q-G11). The artwork window has no Image / Details
  / Sound tabs (lock-states §7): it is one scrolling form with those sections, all of it read-only.
- Checked 2026-12-02 on dev with the schema applied: API tests G1–G3 20/20; in the browser (desktop and
  phone) the banner, read-only, Take over, the draft panel, Start editing, Apply my draft, the 3D editor's
  card, Active now and the badges. 2026-12-03, the artwork window in the 3D editor (desktop): read-only
  for the admin and for the artist, Take over, a stale save refused (nothing written), a clean save from
  version 1 to 2.

**G4 · Production stage (2026-12-02).**
- Schema (owner OK 2026-12-02): on Artwork, the raw scan (`rawModelKey`, `rawModelFileName`,
  `rawModelSizeBytes`, `rawModelTriangles`, `rawModelUploadedAt`, `rawModelUploadedByName`) and
  `modelUploadedByName` ("optimized by Eduardo"). `modelStatus` is unchanged (`none | ready`): "Needs
  optimization" = a raw scan and no optimized model newer than it (`src/lib/objects/rawScan.ts`).
- **Raw scans:** the artist, or a gallerist as one of her artists, uploads a `.glb` up to 500 MB in the
  Object editor's In the 3D space (`POST /api/artworks/[id]/raw-model`: request-upload → presigned PUT to
  the **private bucket** → complete). The server reads the stored file's header and JSON itself (a binary
  glTF 2.0 whose declared length is its size; triangles counted from its meshes) and refuses anything else
  (422, file deleted). A new scan replaces the previous one. The key is left out of every query; the file
  name and uploader are left out of every public read. Never placed in the room, never on a page.
- **The admin:** the same panel shows the scan ("148.3 MB · 2.1 million triangles · uploaded by Maria López,
  25 Nov", Needs optimization), **Download raw scan** (a signed 5-minute link, logged before it's issued,
  admin only) and **Upload optimized version** (today's checker, GLB up to 30 MB). After it: "Optimized by
  Eduardo · 27 Nov", the scan marked Optimized and kept.
- **Lists:** "Needs optimization" chip in the studio's library and the editor's header; the 3D editor's
  Objects list shows raw ones greyed with a lock, "Needs optimization · can't be placed yet" and the hint
  "The Art Room optimizes this scan before it can be placed."
- **Light baking:** admin only (as before), and for an exhibition whose artist has a gallerist (or is
  one), only **In production**: the three bake routes refuse otherwise (409, code `stage`) and the 3D
  editor's Bake panel closes Bake with the reason (Quick bake and View baked room stay). Every other
  exhibition bakes as today (`src/lib/gallerists/production.ts`).
- **Status pages:** the admin's Production checklist counts "1 of 2 in the 3D room · 1 raw scan to
  optimize" and links each waiting scan to its Object's editor. The gallerist's status page, In
  production, lists the steps as status only: "3D objects optimized" / "3D objects: 1 scan being
  optimized", "Light baked" / "Light baking: in progress", "Final check".
- Matrix: `object.raw-upload` (admin, gallerist, artist; on records they may edit). `production` (admin)
  covers the optimized model, the raw download and baking.
- Audit: `object.raw-upload` (file, size), `object.optimized`, `object.raw-download` (in the Originals
  group, "logged like an original download").
- Tests: `e2e/gallerist-production.spec.ts` (API).
- **Cloudflare setting, done 2026-12-03 by the owner:** the private bucket `theartroom-private` (one for every
  environment, each under its own prefix) has a CORS rule: PUT with `content-type` from localhost:3001,
  staging, theartroom.gallery and www, 24 h preflight cache; no GET. Checked: those four origins pass, any
  other is refused. Production relies on its `R2_PRIVATE_BUCKET_NAME` being `theartroom-private` too.
- Deviations: the panel says "The Art Room optimizes large scans…" instead of "Eduardo optimizes…" (no
  names in the copy) and leaves out "You can already use it on the artwork page" (Q-G14). The board's "GLB
  up to 25 MB" reads today's limit, 30 MB.
- Checked 2026-12-02 on dev with the schema applied: API tests 5/5; in the browser the Object editor (as
  the gallerist and as the admin), the production checklist and the gallerist's production steps.
  2026-12-03, with real storage: a .glb scan picked in the Object editor (the gallerist as her artist)
  went from the browser at localhost:3001 to `theartroom-private` (the CORS rule let it through), same
  size in the bucket, 1 triangle read by the server, Needs optimization shown; removed afterwards.

**G5 · High-resolution originals, one upload (2026-12-02, decision 7).**
- Schema (owner OK 2026-12-02): on Artwork, `originalKey` (the master in the private bucket),
  `originalFileName`, `originalUploadedAt`, `originalUploadedByName`; `OriginalUploadLink` (artwork,
  SHA-256 of the token, who made it, sent to, message, expires, used, canceled). `originalImageUrl`
  stays for the masters from before G5.
- **One upload, as before** (`src/lib/originals/masters.ts`, shared by the editor and the link):
  the image goes by presigned PUT straight to the **private bucket**; the server reads it there, makes
  the web image (public bucket) and takes the print sizes from its pixels. It replaces the master
  before it (private or, from before G5, public). The key is left out of every query; the card's
  name, date and uploader out of every public read. No reply carries a master's address or key.
- **Original received** (`components/originals/OriginalPanel`), under the artwork image of image
  works: thumbnail, file name, "9450 × 6750 px · 182.4 MB · uploaded by Lucía Ferrer, 30 Nov 2026".
  The admin: **Download original** ("Logged. The link works for 5 minutes."). Anyone else: "Kept
  private for printing. It can't be downloaded." and "One upload, kept private". Masters from before
  G5 show the same card without a name or uploader.
- **Download original** (`POST /api/artworks/[id]/original`): admin only (`original.download`),
  written to the audit log before the link exists (strict), a signed 5-minute link that downloads
  under the file name. Masters from before G5: the same, signed on the main bucket.
- **Order page:** "Open original" became **Download original** (the same route, logged "From an
  order"), with "Original: name · px · MB". A work with no master keeps today's link to its image.
- **Upload link** (`original.upload-link`: admin, or a gallerist as one of her artists): "Better: let
  Lucía upload it herself…" and **Send upload link to Lucía** while no master is in; the modal (Send
  to, message, Or copy the link; "Works once, for one file, until 7 Dec. Sending a new link cancels
  this one."); then "Upload link sent to Lucía on 30 Nov · works until 7 Dec" with Copy link and
  Cancel link. Emailed (`lib/emails/originalUploadLink.ts`) when an address is given. Later, or after a
  reload (Q-G16, originals-states §5): only the link's hash is kept, so the panel says "We don't keep the
  link itself, for safety. A new link replaces this one." with **New link** (the same dialog; the new
  link cancels the old one at once) and Cancel link.
- **Upload progress in the artwork editor** (Q-G17, originals-states §3, 2026-12-03): the image still
  goes when you press Save; while it travels the save bar shows "Uploading tide-table-2-master.tif · 112
  of 182 MB", a bar, "About 1 minute left. Keep this tab open." and Cancel upload. No bytes for 30
  seconds: amber, "Upload isn't moving · 0 of 182 MB", "No progress for 30 seconds. Check your
  connection, then try again. Nothing is saved yet.", Cancel upload and Try again (a fresh upload
  address, the file from the start). Then "Making the visitors' image and print sizes…" (no bar), then
  "All changes saved". Cancel upload leaves the form as it was, unsaved. Closing the tab meanwhile asks
  "Leave page?" (the pending image is an unsaved change until it's in). The file goes through
  `lib/upload/putWithProgress` (XMLHttpRequest: fetch can't report an upload's progress). The 3D
  editor's artwork window uploads as before.
- **The page it opens** (`/original-upload/[token]`, no login, not indexed): the artwork, the
  message, one file straight to private storage with progress ("112 of 182 MB"), "Thank you, we have
  it", and "This upload link doesn't work anymore" once used, canceled or expired. The link is taken
  by exactly one upload (given back if storing fails); "uploaded by" is the artist; logged as the
  artist "Through an upload link".
- Removing the image, or the artwork, deletes the private master too (and a raw scan, G4).
- Audit: `original.download` (file; "From an order"), `original.upload-link` (to whom),
  `original.upload-link-cancel`; uploads stay `artwork.upload` with the file name.
- Tests: `e2e/gallerist-originals.spec.ts` (API).
- **Before release on an environment:** the private bucket's CORS rule (decision 7), done 2026-12-03 (see
  G4). The move script for the existing masters is a separate step after G5, run only with the owner's OK: `scripts/move-originals-private.ts` (dry run by default; `--apply`
  copies each master to the private bucket, checks its size and points the artwork at it, keeping the
  public copy; `--delete-public` then deletes the public copies whose private copy matches). Not run.
- Deviations: copy says "only The Art Room" for "only Eduardo" and the site's contact address for
  "hello@theartroom.gallery" (no names or addresses in the code).
- Checked 2026-12-02 on dev with the schema applied: API tests 5/5; in the browser the Original received
  card (gallerist and admin), the upload-link offer and the artist's upload page (desktop, phone, used).
  Fixed then: the editor's read didn't carry the master's size, so the card left the MB out.
  2026-12-03, in the browser (desktop and phone): the save bar while the image uploads, stalled after 30
  seconds, Try again (a new upload), Cancel upload, the processing line; the link panel after a reload
  with New link. Later that day, with real storage (nothing simulated): from the browser at
  localhost:3001 to `theartroom-private`, a 12 MB master through the artwork editor's Save (the
  gallerist as her artist) and one through the upload link page, signed out. Each arrived whole (the
  same size in the bucket), and the web image and pixel size were made from it. All removed afterwards
  (masters, web images, records, audit rows).

**G6 · Gallerist management & reassignment (2026-12-02).**
- Schema (owner OK 2026-12-02): `User.galleristStatusAt` (when the gallerist status last changed:
  "Invite sent 29 Nov", "Deactivated 3 Nov"), `User.sessionsRevokedAt` (sessions that signed in before
  it end at their next request). The `invited` / `deactivated` statuses were G1's.
- **One management module** `src/lib/gallerists/management.ts`: `setManagedBy` (Assign artists…,
  Move to, Remove from Maria, Managed by; one or many), `inviteGallerist` / resend / cancel,
  `deactivateGallerist`, `reactivateGallerist`, `activateInvitedGallerist`. Admin only
  (`gallerist.manage`, `artist.reassign`), every change in the audit log.
- **Taking artists away** (remove or move): her access to them ends at once (her view as them is
  re-checked on every request, G1), her editing locks on their records are released (G3; unsaved work
  stays on her device), exhibitions keep their stage. The gallerist who loses them gets an email; on
  a move the one who gets them too. Artists aren't notified.
- **Assigning (Q-G19, 2026-12-03):** the gallerist who gets artists is emailed whenever the admin gives
  them to her, from The Art Room (Assign artists…, Add user with Managed by, the Managed by picker) or
  from another gallerist (Move to): "Eduardo assigned you 2 artists: Lucía Ferrer, Tomás Rivera. You'll
  find them on your dashboard." The admin's first name comes from the session (The Art
  Room if there is none); the move email reads the same now. Deactivating still sends nothing (it
  doesn't go through `setManagedBy`). Checked: the email rendered for one and two artists, without a
  name, and with markup in the names (escaped).
- **Deactivate** (type the name): role gone on her next request, every open session ends
  (`sessionsRevokedAt`), all her locks released, her artists back to The Art Room (each logged as
  Reassigned), exhibitions untouched, nothing deleted; her own account stays an artist's, so she can
  sign in again as an artist. **Reactivate**: active again, with no artists.
- **Invite** (`POST /api/admin/gallerists`): a new account (an unpublished artist account with no
  password), or the existing account with that email when the admin links it (decision 6;
  `GET /api/admin/gallerists/lookup`). An email with a set-password link (7 days, today's
  reset-password page); setting the password makes her active ("Accepted the invite"). Optional
  artists assigned right away. Resend invite (a new link), Cancel invite (back to a plain account,
  artists back to you).
- **Make gallerist (owner, 2026-12-04: "I don't need to send an invite if the artist is already in the
  gallery"):** an account already in the gallery becomes a gallerist at once: the same login, no
  invite, no email, nothing to accept (`makeGallerist`, `POST /api/admin/gallerists/[id]
  { action: 'make', artistIds? }`, logged "Made a gallerist"). Two ways in: Admin › Users ⋮ **Make
  gallerist…** (artists who aren't gallerists), and Invite gallerist, which turns into "Make a
  gallerist" when the email it finds already has an account (instead of linking + inviting). An artist
  a gallerist manages comes back to The Art Room first; invited / deactivated / admins are refused with
  what to do instead. Linking + inviting stays in the API, unused by the dialog.
- **Admin › Team › Gallerists** (`/admin/gallerists`): Active / Invited / Deactivated / All, "4 gallerists
  · 1 online", Artists, Exhibitions in progress ("1 submitted · 1 in production"), Last active
  ("Online now · Editing Salt and Silence · Open", "Invite sent 29 Nov · Resend invite",
  "Deactivated 3 Nov"), ⋮ per status. **Detail** (`/admin/gallerists/[id]`): presence, email,
  "Gallerist since", "Also an artist"; Artists with select → Move to / Remove from Maria / Clear,
  Impersonate, ⋮ Move to another gallerist… / Remove from Maria…, Assign artists…; Exhibitions with
  their stage; Recent activity with Full audit log; Deactivate (or Invite / Reactivate).
- **Users:** Add user gets **Managed by** (Type Artist only; default The Art Room (you)); each artist
  row gets **Managed by…** (the same confirm) and shows "Managed by Maria López"; gallerists show
  "Artist · Gallerist".
- Audit: `artist.reassign` (from → to), `gallerist.invite` (linked / sent again),
  `gallerist.invite-cancel`, `gallerist.activate`, `gallerist.deactivate` (artists back),
  `gallerist.reactivate`.
- Tests: `e2e/gallerist-management.spec.ts` (API).
- Deviations: the artist page's Managed by picker (design §7) is the Users row's **Managed by…**, as
  there's no admin artist page; "Open artist" in the artist row ⋮ is left out for the same reason
  (Impersonate is there). Pronouns on the boards ("her", "she") are names or "they" in the copy.

**G2 + G4 rework · Studio bake + Ready to publish (2026-12-04, owner).** Replaces G2's Submit / Approve /
In production / Ready rounds and G4's admin-only baking. Design and decisions:
`docs/superpowers/specs/2026-12-04-studio-bake-ready-to-publish-design.md`; plan next to it in `plans/`.
- **One flow for every exhibition**, with or without a gallerist: **Draft → Ready to publish → Published**;
  a live show with changes marked ready reads **Ready to re-publish**. No schema change: `ready` is the
  stage; `submitted` / `in_production` rows (`READY_STAGES`) read and move as Ready. Chips: Draft / Ready
  to publish / Ready to re-publish (green) / Published.
- **Moves** (`STAGE_MOVES`, `POST /api/exhibitions/[id]/stage`): `mark-ready` (draft → ready; admin,
  gallerist for their artist, the artist for their own; optional message), `back-to-draft` (ready → draft,
  same people), `send-back` (admin, note required). Mark ready needs, in a baked space, a current bake
  someone opened, the publish gate's own check (409 with `MARK_READY_BAKE_MESSAGES`), and on a live show
  pending changes (409 `nothing`). Publishing still ends the round at draft.
- **Baking:** the artist, or their gallerist viewing as them, runs a full bake in Draft
  (`exhibition.bake` = admin, gallerist, artist); it writes only the draft bake. Marked ready, the bake
  routes refuse everyone but the admin (`requireBakeAccess`: 401 / 404 / 403 / 409 `stage`; also the
  local `bake-files` PUT); the editor's Bake panel says why (`bakeClosed` in the edit read). `bakedBy` is
  the real person. The by-url edit read sends `bakeFingerprint` to everyone who sees the owner view.
- **Bake panel (studio):** the next step follows the bake ("Bake it, then open the baked room…" / "Open
  the baked room to check it…" / "Checked. When it looks right, mark the exhibition ready to publish.")
  and an amber **Baking takes time** box (own computer, processor and graphics card). Admins see neither.
  The review page (`?review=1`) works for them too and marks the bake checked, never while it's marked ready.
- **Gallerist:** status page = **Getting it ready** (featured image + short description, artworks placed,
  "Light: Baked and checked", waiting scans) with **Mark ready to publish** (disabled until the light is
  checked; "No changes since it was published" on a live show), View baked room in the header; marked
  ready, an info callout with **Back to draft**, the 3-step trail and the notes. Lists: tabs All / Drafts
  / Ready to publish / Published, ⋮ View baked room and Mark ready… on drafts; `?ready=1` opens the dialog.
  Home steps and "What gallerists can do" say the same.
- **Studio (artist, or gallerist as the artist):** Home row ⋮ **Mark ready to publish…** / **Back to
  draft…**; the settings page's locked callout has Back to draft; the editor's lock cover reads "Marked
  ready to publish."
- **Admin:** Exhibitions tabs All / **To publish (n)** / Drafts, "Review" under a ready row, the menu badge
  "n exhibitions to publish"; `/admin/exhibitions/[id]`: **Ready to publish** (who marked it and when,
  their message, Light with View baked room, 3D objects, Contents with Open 3D editor, **Publish** /
  **Send back to draft**), or a plain line on drafts and live shows. Admin › Gallerists counts "n ready to
  publish".
- Audit: `exhibition.mark-ready`, `exhibition.back-to-draft`, `exhibition.send-back`; old events keep
  their labels.
- Tests: `e2e/gallerist-review.spec.ts` (6, rewritten), `gallerist-production.spec.ts` (light: whoever
  prepares it bakes in draft; marked ready, only the admin), `bake-api.spec.ts`, `bake-visibility.spec.ts`.
  2026-12-04: these and gallerist-locks / -permissions / -admin-view, bake-publish-gate, bake-save: 60/60.
  Checked in the browser (admin as the gallerist, and as the gallerist's artist): status page before and
  after a bake, Mark ready dialog, locked page, lists, admin list and review page, studio row menu,
  settings Back to draft, editor lock cover, Bake panel, review page.
- Q-G15 is superseded: every exhibition bakes in Draft, none in Ready (but the admin's).

## Questions

Open points; the conservative choice is built meanwhile.

- **Q-G1 Editing from her own pages.** `review-submit.dc.html` edits name, featured image and short
  description on the gallerist's exhibition page. Built: her pages never write; "Exhibition settings" opens
  the studio as the artist (one permission path, impersonation). OK, or should her pages edit directly?
- **Q-G2 Deleting artworks.** Not in the matrix. Built: a gallerist can't delete artworks (also not her
  own, as her own artist account under the gallerist role). Allow for her artists?
- **Q-G3 Sales and payouts while viewing as an artist.** Built: no Print sales; Payouts readable but
  connect / disconnect / Stripe dashboard refused. OK?
- **Q-G4 Profile fields.** Built: a gallerist may change first name, last name, handler and biography of
  herself and her artists; never email, publishing, featuring or role. Photo and signature through the
  studio as the artist. OK?
- **Q-G5 Logins for artists she adds.** Built: she never sees a password; the artist gets no login until
  you invite them from Users. Should adding an artist send them an invite straight away?
- **Q-G6 "New · from …".** Built: shown for 7 days after an admin assigns the artist. Until she opens
  them instead? **Answered 2026-12-04: remove it from the gallerist's artist cards (done; the assign email
  no longer says "marked New").**
- **Q-G8 Ready locks too.** Decision 6 locks Submitted and In production. Built: Ready locks as well (the
  production work is done; an edit would undo it). The admin can send it back. OK?
- **Q-G9 Notes by email.** Built: no emails in the review flow (she sees notes on her pages; you see the
  "to review" badge). Email the gallerist when you send back or approve?
- **Q-G10 The 3D editor while read-only.** The boards disable its tools. Built: the editor isn't opened at
  all; a card says who is editing, with View 3D room (look around) and Take over for you. Safer (nothing in
  the editor can change anything) and much less code. OK? **Answered 2026-12-03: keep as built.**
- **Q-G11 Active now's filter.** The board's select reads "All gallerists". Built: Everyone / Gallerists /
  Artists / Admins. Per gallerist instead? **Answered 2026-12-03: keep as built.**
- **Q-G12 The artwork window inside the 3D editor.** It saves the artwork without a lock or a version of its
  own; a save while someone else edits that artwork is refused by the server with the "is editing" message.
  Give it the full banner and read-only mode too? **Answered 2026-12-03: yes, the version check and the
  banner in the same step. Built (G3).**
- **Q-G13 An artist's own profile save.** `PUT /api/users/[id]` has been admin-only since before G1, so an
  artist saving their own profile in the studio is refused (unchanged here; admins and gallerists, viewing
  as the artist, can save it). Was that on purpose? **Answered 2026-12-03: no, fix it. Built (G1 note):
  an artist saves their own studio profile with a gallerist's limits.**
- **Q-G14 A raw scan on the artwork page.** The board says "You can already use it on the artwork page".
  Built: the artwork page keeps showing the Object's photos until the optimized model is in; a raw scan is
  never served to visitors (up to 500 MB, unchecked). Show it there? **Answered 2026-12-03: keep as built.**
- **Q-G15 Baking an exhibition without a gallerist.** Built: unchanged, any stage (its exhibitions never
  leave draft). Only exhibitions whose artist has a gallerist wait for In production. **Answered 2026-12-03: keep as built.
  Superseded 2026-12-04 by Studio bake + Ready to publish (Built, last note).**
- **Q-G16 Copy link later.** The token is kept only as a hash (the schema you approved), so "Copy link"
  works while the page that made the link is open; after a reload the panel offers Cancel link (and a
  new link). Keep the token readable so Copy always works? **Answered 2026-12-03: keep the hash (a
  readable link in a backup or a dump would let anyone replace the image within its 7 days). After a
  reload the panel says why and offers New link. Built (G5).**
- **Q-G17 Upload progress in the editor.** The editor uploads the image when you press Save, with the
  save bar's "Saving…" as before; the board's "112 of 182 MB · Keep this tab open" is built on the
  artist's upload page only. Add it to the editor too? **Answered 2026-12-03: yes, with a stalled state
  after 30 seconds without bytes. Built (G5).**
- **Q-G18 A gallerist without an artist account.** Every gallerist is an account, and today's studio
  needs it to be an artist's. Built: "She isn't an artist here" makes an unpublished artist account
  that's only hers (nothing shows on the site until it's published). OK? **Answered 2026-12-03: keep as built.**
- **Q-G19 Who gets an email.** Built: the gallerist who loses artists on a remove or a move, and the
  one who gets them on a move. Deactivating sends nothing. Assigning from you (Assign artists…, Add user,
  Managed by) sends nothing: she sees them marked New. Email on those too? **Answered 2026-12-03: yes,
  reusing the move email ("Eduardo assigned you 2 artists: …"); none on deactivation. Built (G6 note).**
- **Q-G7 Originals' address for artists.** Built: no artwork reply carries an original's URL to anyone but
  an admin (artists included; nothing in the studio used it). Since G5, new masters are in the private
  bucket; the ones from before stay on the public bucket until the move script.
