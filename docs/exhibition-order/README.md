# Exhibition order: featured first, the rest shuffled daily (owner, 2026-12-11)

**Status: decided by the owner, designed, ready to build on `feat/AR-200-newsletter-flow` (EO1–EO3).** Small. Spec by
Claude Design; Claude Code writes Built notes and questions (Q-EO…) at the end.

## Why
Exhibitions have no end date, so they pile up newest first and the early ones slide out of sight. The owner chooses
what leads; every other exhibition gets a fair turn.

## The order (home page "Current exhibitions" and the Exhibitions page, the same everywhere)
1. **Featured**, in the order the owner sets. New exhibitions are featured by the owner (no automatic "new" rule).
2. **Every other current exhibition, shuffled once a day**: the same order for every visitor all day, a new one the
   next day (seed = today's date in Europe/Madrid; e.g. sort by a hash of `date + exhibition id`). Not per visit
   (owner agreed): a per-visit order moves cards between back and forward, breaks "Show more" paging and searching
   habits, and makes "the third one on the page" meaningless.
3. **Past** exhibitions (if any are marked past) keep today's order, newest first, after the current ones.

The home page shows the first 6 of this order (today `take: 6` newest). Search and "Show more" on the Exhibitions page
work on this order. Admin lists keep their own order.

## EO1 · Data
`Exhibition.featuredOrder Int?` (null = not featured; 1, 2, 3… = position). No other field. Ask before the migration.
Unpublishing or deleting an exhibition clears it from the featured list (and closes the gap).

## EO2 · Admin › Exhibitions (design: `admin-exhibitions-featured.dc.html`)
- A **Featured on the site** card above the table: the featured exhibitions in their order, each with its cover
  thumbnail, title, artist, a drag handle (the admin's existing `SortableList`, as Content › Home page prints: drag,
  and keyboard with arrow keys), and **Remove** (×, "Stop featuring {title}"). Line under the title: "Shown first, in
  this order, on the home page and the Exhibitions page. The others take turns, shuffled once a day." Empty state:
  "Nothing featured. Exhibitions are shuffled once a day."
- Soft limit: from the 5th, an amber line "More than 4 featured: on the home page the shuffled ones barely show."
  (no block).
- Table: a **Featured** tag (the existing `StatusPill` amber tag with the Star, as Users › Featured) under the title of
  each featured row.
- ⋮ menu, group Exhibition: **Feature on the site** (adds at the end of the list) / **Stop featuring**. Only for
  published exhibitions; on an unpublished one the item is disabled with "Publish it first".
- Saving: each change saves at once (like the Home page prints list), with the usual "Saved" toast; audit log
  `exhibition.feature` / `exhibition.unfeature` / `exhibition.featureOrder`. Admins only.

## EO3 · Public lists
One shared helper (e.g. `lib/exhibitions/publicOrder.ts`) used by the home page and the Exhibitions page; unit tests
for: featured first in order, the rest stable within a day and different across days, past after current. The pages
stay `force-dynamic` as today. Guide: nothing for artists (admin only).

## Designs
Canvas page **Exhibition order**: https://claude.ai/code/artifact/04ff0532-a841-457e-84a5-cd737eb4a56e (copy in
`designs/admin-exhibitions-featured.dc.html`): the Featured card above today's table, the Featured tag in the rows,
the ⋮ menu's **Feature on the site**. Covers are the real ones.

## Questions
- **Q-EO1** (answered) Per-visit vs daily shuffle: daily (owner accepted the proposal, 2026-12-11).
- **Q-EO2** (Claude Code) A **past** exhibition can't be featured, and marking a featured one past takes it off the
  list: otherwise the card would say "shown first" about something the home page doesn't show. OK?

## Built (Claude Code, 2026-12-11)
EO1–EO3 on `feat/AR-200-newsletter-flow`. Tests: `e2e/exhibition-order.spec.ts`.
- **EO1** `Exhibition.featuredOrder`, on dev / staging. **Production needs it before the release**: the home page reads
  it. Unpublishing an exhibition or its artist, marking it past, or deleting it takes it off the list and closes the gap.
- **EO2** `admin/exhibitions/FeaturedExhibitions`, `POST /api/admin/exhibitions/featured`, `lib/exhibitions/featured.ts`.
  Featuring doesn't count as an edit of the exhibition (its "Edited…" date stays).
- **EO3** `lib/exhibitions/publicOrder.ts`, on the home page (first 6) and the Exhibitions page. The order changes at
  midnight in Madrid.
- Guide: no visible change (admin only).
