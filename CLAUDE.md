# The Art Room

## Admin (`/admin`)

The admin panel is being redesigned. Before any work under `/admin` (`src/app/admin/**`,
`src/components/admin/**`), read **[docs/admin-redesign/README.md](docs/admin-redesign/README.md)**,
then `components.md`, `pages.md` and `questions.md` in the same folder. The files in
`docs/admin-redesign/designs/` are the visual spec.

`docs/admin-redesign/` belongs to the design Claude. From the code side, only write the "Built"
status and notes in `pages.md`, the real props in `components.md`, and open points in
`questions.md`.

## American English only (owner, every page)

Everything a visitor, artist, gallerist or admin can read (UI, emails, guide, alt text, errors) uses American spelling
and words: color, center, gray, meter, behavior, favorite, catalog, canceled, "aligned" not "lined up nicely". Never
British spelling or British slang. Applies to new copy and to any copy you touch.

## Keep the guide current (every change, every branch)

The artist & gallerist guide (`src/content/guide/*.mdx`, spec `docs/artist-guide/README.md`) must match the app. In
**the same PR** as any change an artist or gallerist can see (a label, button, panel, step, rule, or who can do what):
1. Find the articles it touches: `pnpm guide:check` (lists articles whose `covers:` files changed), or search
   `src/content/guide/` for the label you changed.
2. Update only what changed: the step's words, the `help:` tip, `covers:` if files moved, and set `reviewed:` to today.
   Keep it short (README "Little text").
3. A changed screen: add or adjust its entry in `src/content/guide/shots.ts` and run `pnpm guide:shots` for those ids.
   A changed movement shown in a clip: re-record that clip and say so in the PR.
4. Something new with no article yet: add a line under *Guide to-do* in `docs/artist-guide/README.md` for Claude Design.
5. Say in the PR description which articles, shots and clips you updated, or "Guide: no visible change".
Until GU1–GU5 exist, do step 4 for every visible change instead.

## Planned features (specs by the design Claude)

Each has a README with the owner's decisions, the design files and a build order. Read it before starting.
- **Second language for the 3D space:** `docs/wall-languages/README.md` (designs in `docs/wall-languages/designs/`).
- **Lightbox** (presentation option for image artworks): `docs/lightbox/README.md`.
- **Admin › Gallery › Feedback list:** `docs/admin-redesign/feedback-list.md` (step F1 in `docs/admin-redesign/pages.md`).
- **Objects** (3D artworks: sculptures, decorative pieces; phase 1 = library, editor, GLB upload, visitor pages without the 3D room): `docs/objects/README.md` (designs in `docs/objects/designs/`).
- **Unique pieces** (originals first, prints as the complement: Order print / Buy original under a cap / Inquire to buy; plan agreed 2026-12-12, designs done 2026-12-13, **phase 1 built on `feat/AR-201-unique-sales`**): `docs/unique-sales/PLAN.md`, build steps in `docs/unique-sales/BUILD.md` (supersedes `docs/unique-sales/README.md` and its designs wherever they differ).
- **Take a peek** (promotional: a looping circle that opens the unboxing video, on homepage, Prints, exhibition, artist and artwork pages and the cart; branch `feat/AR-192-promotional-videos`; build T1–T5): `docs/take-a-peek/README.md` (designs in `docs/take-a-peek/designs/`, media in `public/videos/take-a-peek/`).
- **Artist studio: Print sales, How it works, Send us a message** (approved 2026-11-30, build S1–S4): `docs/artist-sales/README.md` (designs in `docs/artist-sales/designs/`).
- **Gallerists: role, review flow, edit locks, production stage, private originals** (agreed 2026-12-01, designs approved as a first approach 2026-12-01, build G1–G6 on `feat/gallerists`; G7 unique-piece checkout NOT approved, conflicts with docs/unique-sales): `docs/gallerists/README.md`.
- **Gallerists designs** (G1–G6 boards: gallerist dashboard + phone, review flow, edit locks, Admin › Gallerists, originals, 3D objects, audit log, permissions; start with `Main.dc.html`): `docs/gallerists/designs/`.
- **Gallerist cut** (a % of the gallery commission per managed artist, set by the admin in Admin › Gallerists; My cut / Gallerist cut on sales; gallerist Sales page; prints only, counted when the order is Done; approved 2026-12-04, build GC1–GC6 on `feat/gallerist-cut` from `feat/gallerists`, GC1 needs a schema OK): `docs/gallerist-cut/README.md` (designs in `docs/gallerist-cut/designs/`).
- **Artist & gallerist guide** (in-studio guide pages, editor Help panel, auto screenshots and clips; approved 2026-12-09, built GU0–GU6 and P1–P4 on `feat/AR-199-add-artist-guide`): `docs/artist-guide/README.md`.
- **Price and edition lock once on sale** (owner 2026-12-09: before a work is on sale the artist changes everything; once on sale, its prices and open vs limited are final for the artist, with a check at Start selling; admins and gallerists, also when viewing as an artist, change and unblock; only the admin deletes a work on sale, or unblocks it for its artist; build P1–P4): `docs/price-lock/README.md`.
- **Newsletter** (footer subscribe with double opt-in, one-click unsubscribe, Admin › Subscribers with delete, Admin › Newsletter editor sending HTML issues through Resend; designed 2026-12-11, build N1–N7): `docs/newsletter/README.md` (designs in `docs/newsletter/designs/`).
- **Exhibition order** (featured exhibitions first in the owner's order, set in Admin › Exhibitions; the rest shuffled once a day; home page and Exhibitions page; build EO1–EO3 on `feat/AR-200-newsletter-flow`): `docs/exhibition-order/README.md`.
- **Exhibition sound** (one sound file per exhibition: music, the artist's voice, anything; set with the 3D editor's Sound tool, never a sound work; visitors start with it off and switch it on before entering or in the room menu; build BS1–BS4 on `feat/AR-200-newsletter-flow`): `docs/background-sound/README.md`.
- **Send as a gift** — **ON HOLD, to be implemented later: do NOT build yet** (owner, 2026-12-07). Agreed points and open questions: `docs/gifting/README.md`.
- **Sizes in cm or inches** (visitor switch, cm default, never by country): `docs/public-redesign/units.md`.
- Visitor-facing rule: no rounded corners on public/room windows and buttons (`docs/public-redesign/README.md`,
  "Square corners for visitors"); admin and studio unchanged.
