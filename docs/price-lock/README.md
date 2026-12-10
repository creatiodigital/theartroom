# Price and edition lock once on sale (owner decisions, 2026-12-09)

> "Prices will be blocked for artists… If they want to change it they have to ask me. Prices will not be blocked for
> gallerists and admins. I don't want any surprises, a dumb artist adding 10.000 by mistake."
> "Gallerists and admins impersonating can change prices and unblock artworks."
> "If they make a mistake on the price or the open vs limited, too bad for them. They will need to ask for help.
> Of course IF the artwork is put to start selling. If not, they can change it freely."
> "As it is very delicate to stop or change an artwork in the middle of a limited series, let's not facilitate the
> change. This would be a very unlikely probability. Like an emergency."

**Status: decided by the owner, ready to build (P1–P4, on its own branch from `develop`).** Behavior change, enforced
by the API, not only in the UI. Spec by Claude Design; Claude Code writes Built notes at the end and questions as
Q-P…. No schema change expected (Q-P1 if one is needed).

## The rule

**Before a work is on sale, the artist changes everything freely. From the moment it goes on sale, its prices and its
edition type (open or limited) are final for the artist.** Gallerists and admins can still change them and unblock.

| Who | Before on sale | Once on sale: change a price or open/limited, unblock |
|---|---|---|
| Artist | Free | **No.** "Ask to change it" (P3) |
| Gallerist (her managed artists), also while viewing as one | Free | **Yes** |
| Admin, also while viewing as an artist | Free | **Yes** |

The real signed-in person's role decides, never the account being viewed (owner: yes).

**Limited editions are stricter (owner: emergencies only).** Once a limited size is on sale, its size, copies and
price are final for **everyone but the admin**: gallerists can't change or unblock it, and the artist gets no
"Ask to change it" link for it. The admin's existing unblock (per size, and `unblock-edition`) stays the only way,
with an emergency confirm (P1). Open editions follow the table above.

**"On sale"** (one helper, e.g. `isOnSale(artwork)` in `lib/artwork/`, used by every check):
- **Open edition:** after **Ready to sell** (today's `editionLocked`).
- **Limited edition:** a size is on sale once **published**. Its price is final; sizes not yet published stay free;
  the edition type is final once any size is published (today's `editionLocked`).

Prices covered: the open edition's **Your price per print** (`printPriceCents`) and each published limited size's
price (`LimitedVariant.priceCents`).

**Unique pieces are out of scope** (owner, 2026-12-09: they need a session of their own). Nothing about
`suggestedPriceCents` or unique pieces changes in P1–P3.

## P1 · The lock (API first)
- Today's edition-type lock already matches the rule; keep it. New: the **prices** of a work on sale are locked the
  same way. The artwork PUT, variant saves (`lib/editions/saveSingleVariant.ts`, `saveLimitedVariants.ts`) and any
  batch route refuse an artist's change: **409** `"This work is on sale, so only The Art Room can change its price.
  Ask us from the artwork's Sales section."`
- Put the checks in the one permissions module (`lib/gallerists/permissions`): `price.change` (open edition) for admin and gallerist (her managed artists); `limited.change` (a published limited size's price, and
  every limited unblock: per size and `unblock-edition` on a limited work) for **admin only**, as today; unblocking an
  open edition for admin and gallerist. Never the artist. Update docs/gallerists' "What gallerists can do" page for
  the open-edition part; production (baking rules, originals, publishing exhibitions) stays as it is.
- The admin's unblock of a limited size (or of a limited work) asks first, in the admin's existing confirm dialog:
  title **Unblock a limited edition?**, body **Buyers may already own numbered copies of this edition. Change it
  only in an emergency, and tell the artist.**, buttons **Cancel** (default focus) and red **Unblock**.
- The audit log records every price set or changed **with the old and new amount**, and every unblock.

## P2 · No surprises when the work goes on sale
- **Ready to sell** (open) and **publishing a size** (limited), done by an artist, open a confirm dialog first (the
  studio's existing confirm dialog):
  - Title: **Check before you start selling**
  - Body: **Open edition · You'll earn €{amount} for every print of "{title}"** (limited: **Limited edition**, then
    "{size} · {copies} copies · €{amount} per print" for the size being published).
    In gray under it, open: **Once it's on sale, only The Art Room can change the price or switch between open and
    limited.** Limited: **Once this size is on sale, its size, copies and price are final. They can't be changed.**
  - From **€1,000** per print (constant `PRICE_CHECK_THRESHOLD_EUR`, owner can change it), an amber line above the
    buttons: **That's a high price per print. Please check the number of zeros.**
  - Buttons: **Go back** (default focus) and dark **Start selling**.
- Gallerists and admins don't get the dialog.

## P3 · Asking for a change
- On an **open edition** on sale, for the artist, the price and the Open / Limited choice show
  read-only (same field style, disabled) with **To change it, ask us.** and a link **Ask to change it**.
- On a **limited size** on sale: read-only, with only **This size is on sale. Its size, copies and price are final.**
  No link, no prefilled request (owner: don't make changing a limited series easy).
- The link opens the studio's existing message box ("Have a question? Send us a message.", docs/artist-sales S4),
  prefilled `Please change the price of "{title}" from €{old} to €` (or `Please change "{title}" from an open to a
  limited edition.` / the reverse), cursor at the end. It arrives as today's messages do. No new request system.

## P4 · Deleting a work on sale (owner, Q-G10)
- A work **on sale** (same `isOnSale` helper) can be deleted **only by the admin**. The artwork DELETE route refuses
  anyone else: **409** `"This work is on sale, so only The Art Room can delete it."` (Gallerists never delete works.)
- The admin can **Unblock** it for deleting (the artwork's admin actions, logged in the audit log): from then its
  artist can delete it as any other work; the unblock lasts until the work is deleted or put on sale again.
- A work **with orders** still can't be deleted by anyone (today's database rule), unblocked or not.
- Studio artworks list, for the artist, on a work on sale: the delete action stays visible but opens a short dialog
  instead of the delete confirm: title **This work is on sale**, body **Only The Art Room can delete a work that's on
  sale. Ask us if you need to.**, buttons **Close** and **Ask us** (opens the studio message box, prefilled
  `Please delete "{title}".`).
- Guide: the introduction's "What deleting does" adds **"A work on sale can only be deleted by The Art Room."** once
  P4 is live.

## Copy that changes (artist only; gallerists and admins keep today's wording)

| Where | Today | New |
|---|---|---|
| How it works › What you earn (`components/dashboard/HowItWorks`) | "A fixed amount for every print, agreed with you in advance: one amount per artwork, or per size for a limited edition. The paper, frame or any other choice the buyer makes never changes what you're paid." | "A fixed amount for every print, agreed with you in advance: one amount per artwork, or per size for a limited edition. Once a work is on sale, only we can change it, so ask us any time. The paper, frame or any other choice the buyer makes never changes what you're paid." |
| Your price per print, help (`ArtworkEditForm`) | "This is the amount you earn per print sold. Production, shipping, gallery fee and VAT are added separately at checkout." | "…added separately at checkout. Once the work is on sale, only The Art Room can change it." |
| Ready to sell, before | "Confirms this artwork is ready to sell. This locks the series type to “Open” — you can’t switch it to a limited edition afterwards. Your price and printing options stay editable." | "Confirms this artwork is ready to sell. After this, your price and the edition type can only be changed by The Art Room. Your printing options stay editable." |
| Ready to sell, on sale | "This open edition is on sale. Price and printing options remain editable." | "This open edition is on sale. Printing options remain editable; to change your price, ask us." |
| Edition variants help | "…Once you start selling, the edition is locked — only the price can still be changed (raise it as copies sell)." | "…Once a size is on sale, its size, copies and price are final. Check them before you publish." |

## Guide
The introduction ("How The Art Room works", section 7 "Edition and price: decide before you sell") states the rule
once P1–P3 are live (CLAUDE.md "Keep the guide current").

## Questions
- **Q-P1** If the lock needs a stored flag, say so before any migration.
- **Q-P2** Answered (owner): gallerists and admins, also while viewing as an artist, change prices and edition type
  and unblock.
- **Q-P3** Works already on sale on release day: their prices become final for their artists. *Meanwhile:* yes; say
  so in the release note.
- **Q-P4** Does a studio message from an artist reach her gallerist today? If not, say so. *Meanwhile:* The Art Room only.
- **Q-P5** Unique pieces: deferred to their own session (owner). Not part of this work.
- **Q-P6 · Claude Code** After the admin unblocks a limited size, its artist can't put it back on sale: the size's
  **Ready to sell** calls the size's block route, which is admin-only, so the artist sees "Failed to put variant on
  sale." This was already the case before P1. **Owner 2026-12-10: fix it. Fixed:** the block route now accepts the
  admin or the work's own artist (also anyone viewing as them); unblocking stays admin-only. One case added to
  `e2e/price-lock.spec.ts`; it fails with 403 on the old route.

## Built notes (Claude Code, 2026-12-09, `feat/AR-199-add-artist-guide`)

On the owner's branch (he asked for P1–P4 after GU0), not a branch of its own. No schema change (Q-P1): "on sale" is
today's `editionLocked`, and a limited size is on sale while `published` and `blocked`.

**P1**
- `lib/artwork/onSale.ts`: `isOnSale`, `isSizeOnSale`, `PRICE_CHECK_THRESHOLD_EUR` (1000), and the 409 messages.
- Permissions: `price.change` (admin, gallerist), `limited.change` (admin), `artwork.delete-on-sale` (admin). The
  real person's role decides (`getActor`), also while viewing as someone else.
- Refused with 409: the artwork save (open price, open ↔ limited, a live size's price), the size's own save and the
  new-size route (open ↔ limited). A size's name still changes for everyone. A refused save writes nothing.
- A live size's price refused for an artist or gallerist says **"This size is on sale. Its size, copies and price
  are final."** (the P3 wording), not the open-edition message, which points to an "Ask" link that limited sizes
  don't have.
- A size the admin unblocked is no longer on sale: its price changes again for its artist, as before P1.
- Unblock: an open edition by the admin or its gallerist; a limited work or size by the admin only, after the
  emergency confirm (**Cancel** focused, red **Unblock**). Before, only a super admin saw the work's Unblock button.
- Audit log, group **Prices and unblocks**: **Set or changed a price** (one line per price, with the size's name:
  "Large · Price €80.00 → €120.00") and **Unblocked** (open edition, limited edition, or one size).
- "What gallerists can do" (`components/gallerist/PermissionsGuide.tsx`) lists both: open editions yes, limited
  sizes on sale no.

**P2** `StartSellingDialog`, artist only, for Ready to sell (open) and a size's Ready to sell (limited). Ready to sell
now saves the form first, so the dialog's price is the one that goes on sale.

**P3**
- The link opens the studio message box in a dialog (`AskUsDialog`), prefilled, cursor at the end.
- Q-P4: a studio message reaches The Art Room only (`ADMIN_EMAIL_TO`), never the gallerist.
- Edition variants help: gallerists see the new wording too, since they can no longer change a live size's price.
  Only the admin keeps today's.

**P4**
- The DELETE route refuses a work on sale but for the admin. The admin's **Unblock** on an open edition is the
  "unblock for deleting"; a limited one keeps the emergency confirm.
- Studio list dialog: × top right and **Ask us**, no **Close** button (owner's rule: every window closes with the ×
  alone).

**Copy**: the five rows above, for artists only.

**Release note (Q-P3)**: works already on sale on release day have their prices locked for their artists.

**Tests**: `e2e/price-lock.spec.ts` (routes, artist and admin), the size lock in
`e2e/limited-variant-save.spec.ts`.
