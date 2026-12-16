# Artist & gallerist guide (AR-199)

**Status: ready to build (owner, 2026-12-09). Scope: prints and the guide; unique pieces wait for their own session.** Order: GU0, then
`docs/price-lock` (P1–P4), then GU1–GU6. All owner questions answered; unique pieces deferred. Branch `feat/AR-199-add-artist-guide`.

## Who does what

- **Claude Design** (plans and designs) owns this folder: this README, the article outlines and copy drafts, and the
  designs in `designs/` (source of truth: the design canvas linked there). Answers Claude Code's questions here.
- **Claude Code** (implements, in the IDE) builds GU0, P1–P4 (`docs/price-lock`) and GU1–GU6 in order on this branch. From the code side it writes only:
  a **Built notes** section at the end of this file (one entry per step: what was built, what was kept, how it was
  verified), and open points as **Q-G… · Claude Code → Claude Design / owner** entries under *Questions*, each with a
  *Meanwhile:* line, as in `docs/admin-redesign/questions.md`. Facts in the copy that the code contradicts: the code wins;
  fix the copy and say so in Built notes.
- **The owner** answers the questions and approves the designs before GU1 starts.

## Why

The gallery is growing faster than the owner can mount shows. Artists and gallerists need to learn, on their own, the
basics of creating, decorating, updating, baking and getting an exhibition ready to publish. The guide must stay true
while the editor keeps changing (it changed several times in November alone: Spots → Hanging, Floor plan, studio bake).
Only signed-in artists and gallerists see it.

## The decision: a guide inside the studio, written as text, with screenshots the code takes itself

| Option | Easy to make | Easy to keep current | Verdict |
|---|---|---|---|
| PDF | Yes | No: a separate file to re-export and re-send, old copies live on in inboxes, no links into the app | Not as a source. The guide prints to PDF from the browser (print stylesheet) for anyone who wants one. |
| Video walkthroughs | Medium | No: any label or layout change means re-recording, and you can't fix one word | Only a few short silent clips, for things that are about movement (phase GU6, optional). |
| Product tour (step-by-step bubbles over the UI) | Medium | No: breaks with every UI change, and fights the 3D canvas for clicks | No. |
| **Short articles in the studio + auto screenshots + "?" links in the editor** | Yes | **Yes**: text is edited in the same PR as the feature, screenshots are re-taken by one command, broken references fail the build | **Chosen.** |

One source (Markdown files in the repo) feeds three places: the Guide pages, the editor's Help panel, and the printed /
PDF version.

## Visual first (owner, 2026-12-09: "as many visuals as possible")

People skim, and many artists think in pictures. Every article is built from visuals, with text as captions:
- **Every step has a picture**: an annotated screenshot (`<Shot>`, numbered markers placed from the page) or, for a
  movement, a clip (`<Clip>`). No step is text only.
- **Every article opens with a hero**: a 10–20 s silent looping clip of the whole task, or a large annotated
  screenshot until the clip exists. Clips for articles 3, 4, 6 and 10 come in GU2; the others in GU6.
- **Diagrams only for ideas, never for screens** (in code, so they never need re-shooting): the journey *Create → Hang
  → Light & set up → Bake → The Art Room publishes*, the bake states (*Out of date → Baking → Current*), the gallerist
  stages, "one work, many exhibitions". Anything that is a screen is a real screenshot.
- **Compare**: two real shots side by side where a setting changes the look (before and after baking above all).
- **Thumbnails** on every article card; **tool chips** (`<Tool>`: the real icon + label) inline in the text.
- The Help panel in the editor shows the same small pictures next to each tip, and a clip when the article has one.
- **Little text** (owner: "no endless text that no one will read"): one line under the title, then steps. A step is a
  title of a few words + at most one short sentence + its picture. At most 6 steps an article; longer → split it. No
  intro paragraphs, no "In this article…", no repeating what the picture shows. Tips are one line.
- **American English** (owner): color, center, gray, meter… never British spelling or slang (CLAUDE.md).
- **Real screens only** (owner, 2026-12-09): every picture is a screenshot or screen recording of the real app (studio,
  3D editor, wall view), with its real buttons and labels. Never redraw, illustrate or "recreate" the UI, and never
  invent pictures of rooms or works: people must recognize exactly what they will see. Until a shot exists, leave an
  empty gray screenshot space with its name. Markers and captions are the only things drawn on top.
- **The app's own icons only**: the Phosphor icons the code already uses for that tool or menu item, at the same
  weight (light; fill when pressed or active). No new icons in the guide. The one new icon this feature adds is the
  **Guide** menu item: Phosphor `BookOpenText` (approved).
- **The editor is a draft until baked** (owner): before a bake the 3D view is only a working draft, with no real light,
  shadows or final colors. The guide says so where people judge the room: the guide home (draft vs baked, side by
  side), the first-visit card, the Help panel's tips, and the Lighting and Baking articles. Judge the room after
  baking, never before.
- Every visual has a text alternative (`alt`, captions on clips, the steps' words), so the guide still works on a slow
  connection or with a screen reader.

## What the user sees

1. **Guide in the menu.** `/dashboard/guide` in the artist studio and `/gallerist/guide` in the gallerist area: same
   pages, each in its own shell. Menu foot, next to *How it works* (artist) or *What gallerists can do* (gallerist):
   **Guide** (Phosphor `BookOpenText`, approved). Index page: the articles grouped (below), a search box (client-side, over titles and
   headings), *Last updated* on each article. Gallerists see every article; artists don't see the gallerist group.
   `robots: noindex`, behind the existing layouts' sign-in.
2. **Help in the 3D editor.** One more tool at the foot of the toolbar, **Help** (`Question`), opening the existing
   `ToolPanel` shell on the right: a few tips for what is in front of you (the panel you last used, or the editor in
   general) and **Open the full guide ↗** (new tab, so nothing in the editor is lost). Each tool panel's header gets a
   small **?** next to ×, linking to its article's section. The wall view's left panel header gets the same **?**.
3. **A first-visit card in the 3D editor.** Small, dismissible, bottom-left: *New to the editor? Three things to know*
   (move by clicking the floor, double-click an outlined wall to hang works, bake before you publish) + **Open the
   guide**. Shown once per person. Nothing is drawn over the 3D canvas itself (editor3d.md: don't touch the canvas).
4. **"Something out of date?"** at the end of each article: sends a message through the existing studio message box /
   feedback API, with the article's name attached, so the people using the guide tell us when it has drifted.

## Articles (v1)

Each is short (one screen or two), task-first ("To light a wall: …"), with numbered steps and one screenshot per step
where it helps.

**Getting started**
0. **How The Art Room works** (read this first; design `designs/guide-intro.dc.html`). Facts, checked in the code
   2026-12-09: (1) works live in the artist's library (Artworks); exhibitions use them, never own them; texts, videos
   and sounds added on a wall are library items too. (2) One work can be in any number of exhibitions: title, image,
   description, prices and sale mode are shared (edit once, changes everywhere); placement, size on the wall, frame,
   mat, paper border, support and shadow are per exhibition (`ExhibitionArtwork`). (3) Deleting an exhibition keeps
   the works and their details (only that exhibition's placement and framing go); deleting a work removes it from
   every exhibition and from everywhere it appears (its artwork page, the Prints page), and can't be undone; a work
   with orders can't be deleted (database `Restrict`, API 409 "This artwork has orders…"; no admin override); gallerists can't delete works. (4) The editor is a draft until
   baked. (5) For prints, the size on the wall is a reference: buyers choose their print size. (6) The file sets the print sizes
   (`lib/print-providers/printspace/sizeBounds.ts`): measured on upload; smallest 20 cm short side; largest sharp at
   300 DPI, capped at 110.5 cm short side and 200 cm long side; proportions kept; under 2,362 px on the short side, no
   prints. If these numbers change in code, this article changes in the same PR. (7) Edition and price, decided before selling
   (`docs/price-lock/README.md`, written to match it once P1–P3 are live): before a work is on sale the artist changes
   everything freely; once the artist puts it on sale, its price and open vs limited are final for the artist (open
   edition: ask us or your gallerist; admins and gallerists, also viewing as the artist, change and unblock); a
   published limited size's size, copies and price are final for everyone but the admin, emergencies only. (8) You prepare, The Art Room publishes.
1. Your studio at a glance (artworks, exhibitions, where things are).
1b. Selling an original (pickup address, Sell as unique piece, the price and our commission, photos, approval). Built
   2026-12-13.
2. Create an exhibition (settings: title, space, dates, the second language).

**In the 3D editor**
3. Moving around and the toolbar (click to move, drag to look, the tools, Exit).
3b. Size and proportions: the link button (Lock proportions when resizing: width and height change together; Shift
   while dragging does the same) and Use image proportions (resets the box to the image's shape; the wall fills the box
   with the image, so a box of another shape cuts off the work's edges). Also a step in article 4.
   **Reference size** (owner, 2026-12-09): for a print, the size on the wall is only a reference: prints come in a
   range of sizes and the buyer chooses one ("Largest print on sale" already shows the top of the range). One short
   line next to the size step. Unique pieces (real size) wait for their own session.
4. Hanging works on a wall (Hanging, double-click a wall, From library, drag and snap, helpers, Save / Save & close).
5. Text, shapes, video and sound on a wall; autofocus groups; presets.
6. Lighting (soft light, ceiling lights, track lamps and the lamp picker).
7. Walls, windows, floor, benches and display panels.
8. Objects and the floor plan.
9. The view (field of view, eye level).
9b. Exhibition sound (upload, rights and credit, how it plays). Built 2026-12-11.

**Finishing and updating**
10. Baking the room: what it is, when it goes out of date, Bake vs Quick bake, reviewing the result.
11. Ready to publish, and changing a show that is already live (what needs a new bake, who publishes).

**For gallerists**
12. Working for your artists: switching to an artist, what you can and can't do, edit locks and "Active now".
13. Taking an exhibition to production (stages, sending back, the admin's last word).

## How it is built (maintainability first)

### Content as MDX files
- `src/content/guide/<slug>.mdx`, one per article. Front matter:
  ```yaml
  title: Baking the room
  group: finishing            # getting-started | editor | finishing | gallerist
  audience: all               # all | gallerist
  order: 10
  summary: Light that looks real, baked into the room before you publish.
  reviewed: 2026-12-09        # set whenever the article is checked against the app
  covers:                     # the code this article describes (used by the freshness check)
    - src/components/editview/BakePanel/**
    - src/lib/bake/**
  ```
- Rendered with `@next/mdx` (needs the owner's OK: it is a new dependency; nothing for Markdown is installed today).
  Alternative without a dependency: articles as TSX like `HowItWorks`, at the cost of harder editing.
- MDX components, so the text never copies what the code already knows:
  - `<Tool id="lighting" />` shows the toolbar's real icon and label. The toolbar's labels, icons and tooltips move into
    one list (`editview/Menu/editorTools.ts`) that both `Menu` and the guide read. A rename such as Spots → Hanging then
    reaches the guide by itself. Same for the wall view's add bar (`From library`, `Image`, …).
  - `<Shot id="wall-add-bar" />` a screenshot with its caption and numbered markers (below).
  - `<Steps>`, `<Tip>`, `<Note>`, `<Clip>` (GU6).
- The Help panel's tips come from a short `help:` block in the same file (front matter), keyed by panel, so there is
  only one place to edit.

### Screenshots taken by a script
- `pnpm guide:shots`: a Playwright script (`scripts/guide/`) with its own config, reusing the 3D suite's setup (real GPU
  Chrome, dev database only, refuses production, read-only: every non-GET request refused, as in the step 18 checks).
- It signs in as a dedicated **Guide demo** artist, opens a **Guide demo** exhibition kept for this (good-looking works,
  every feature in use), drives the UI to each state in `src/content/guide/shots.ts` (e.g. "open Lighting, expand
  Track lamps, pick lamp 3") and saves `public/guide/shots/<id>.webp` at 2× plus `<id>.json` with the bounding boxes of
  the elements the markers point to.
- The page draws the numbered markers from that JSON, so after a re-shoot the markers still sit on the right button.
  Nothing is painted into the images by hand.
- Re-shooting everything after a UI change is one command (a few minutes, on the Mac, like `pnpm test:e2e:3d`).

### The owner makes nothing (owner, 2026-12-09: "I don't want to spend time creating demos myself")
- **`pnpm guide:seed`** (Claude Code writes and runs it): creates or resets the **Guide demo** artist and exhibition on
  the dev database in one go: the artist, a handful of works, the exhibition in a baked space with track lamps and
  windows, works hung and framed, lit, benches on, baked. Idempotent: re-running it rebuilds the demo exactly, so
  shots and clips always start from the same room. Never touches production. Works: copies of works already on the dev
  database (Q-G12 says which artist's works may appear).
- Screenshots (`guide:shots`) and clips (`guide:clips`) are taken and checked by Claude Code, who looks at every
  shot and the key frames of every clip before committing them. The owner only sees them in the guide, like any
  artist, and can say "Out of date? Tell us".

### Clips, recorded by a script (Claude Code builds and runs it)
- `pnpm guide:clips <ids>`: the same Playwright setup as `guide:shots` (real GPU Chrome on the owner's Mac, dev
  database, Guide demo exhibition, read-only), driving each scripted task in `src/content/guide/clips.ts` (e.g. "open
  the wall view, drag Naturaleza Naturada from the library, let it snap, Save & close") at a calm, human pace.
- Recorded with Playwright's video capture, with a visible cursor drawn into the page only while recording, then cut
  and compressed with ffmpeg to a small silent MP4 (plus a poster frame) under the same hosting as the Take a peek
  videos.
- **No words inside the video.** Captions are text the guide page shows under or over the clip, so changing a word
  never means re-recording, and a screen reader reads them.
- A clip is re-recorded only when its task's screens change (`guide:check` lists it next to its article). The 3D
  steps need the real GPU, so recording runs on the Mac, like `pnpm test:e2e:3d`.

### Keeping it current
1. **References can't break silently.** A unit check (part of `pnpm test` / pre-push) fails when an article uses a
   `<Tool>` or `<Shot>` id that doesn't exist, a shot's image is missing, or an editor **?** link points to a section
   that doesn't exist.
2. **Drift is flagged.** `pnpm guide:check` (in the pre-push hook as a warning, not a block) lists every article whose
   `covers` files changed in commits after its `reviewed` date: "Baking the room may be out of date: BakePanel.tsx
   changed 3 times since 2026-12-09".
3. **Rule for every future feature.** `CLAUDE.md` has ("Keep the guide current"): any change a user can see under `editview/`, `wallview/`,
   `floorview/`, exhibition settings or the gallerist flow updates its guide article in the same PR (text, `pnpm
   guide:shots` for the affected shots, `reviewed` date). Each feature README (`docs/<feature>/README.md`) gets a
   "Guide" line saying which article it changes.
4. **Users report drift** through "Something out of date?" (above).

### Access
The pages live under the `/dashboard` and `/gallerist` layouts, which already require a signed-in artist or gallerist
(admins see both). Screenshots in `public/` can be opened by anyone who has the exact URL; they only show the demo
exhibition, so that is acceptable. If the owner wants them private too, they are served through a signed-in route
instead (Q-G4).

## Build order

- **GU0 · Clearer control names** (`labels.md`, design `clearer-names.dc.html`). Labels only.
- **P1–P4 · Price and edition lock, and deleting, once on sale** (`docs/price-lock/README.md`), so the guide describes the final rule.
- **GU1 · Guide pages, text only.** MDX setup, `/dashboard/guide` + `/gallerist/guide`, index, article layout, print
  stylesheet, menu items, `editorTools.ts` + `<Tool>`. Articles 3, 4 and 10 written first (move, hang, bake: the ones
  people get stuck on). Useful from day one.
- **GU2 · Screenshots.** `pnpm guide:seed` (demo artist + exhibition on dev), `pnpm guide:shots`, `<Shot>` with markers, shots for GU1's
  articles.
- **GU3 · Help in the editor.** Help tool + panel, **?** in panel headers and the wall view, first-visit card.
- **GU4 · The other articles**, including the gallerist group.
- **GU5 · Freshness.** Reference check, `pnpm guide:check`, CLAUDE.md rule, "Something out of date?".
- **GU6 · The remaining clips.** 10–20 s silent loops recorded by the same script, hosted like the Take a peek videos.
  Re-recorded only when their article's screens change.

## Style

Every article follows `style.md` (words, pictures, the step-by-step pattern, look). Read it before writing one.

## Clearer control names

Unclear knobs are renamed before their articles are written (owner, 2026-12-09): `labels.md`. Build it as its own
small step **GU0**, before GU1, so the guide's words and shots use the new names.

## Designs

In `designs/` (copies; source of truth: the canvas https://claude.ai/code/artifact/04ff0532-a841-457e-84a5-cd737eb4a56e).
Read them as the visual spec and build with the existing React + SCSS pieces (studio shell, `editorChrome/ToolPanel`);
don't copy markup. The pictures are crops of the owner's own screenshots; gray boxes are shots still to take with
`pnpm guide:shots`. Unique-piece content in any board waits for its own session.

| File | What it shows | Step |
|---|---|---|
| `guide-style.dc.html` | The style sheet: words (yes / no), pictures, one article's anatomy, look. Same as `style.md` | All |
| `guide-home.dc.html` | `/dashboard/guide`: Guide in the menu foot, search, the 2-minute tour, "The editor shows a draft", the five steps, article cards with real thumbnails or gray boxes, "Tell us" | GU1 |
| `guide-intro.dc.html` | Article 0, How The Art Room works: library, one work in many exhibitions, deleting, draft until baked, size on the wall, print sizes from the file, edition and price, you prepare and we publish | GU1 |
| `guide-article.dc.html` | An article (Hanging works on a wall): breadcrumb, Print or save as PDF, chips, hero clip, 6 steps each with an annotated picture, one tip, Next, "Out of date? Tell us" | GU1, GU2 |
| `editor-help.dc.html` | 3D editor (owner's screenshot): **Help** tool (NEW) at the toolbar's foot, Help panel (last-used panel, clip, tips, links, Open the full guide), first-visit card | GU3 |
| `building-blocks.dc.html` | `<Shot>`, `<Clip>`, `<Compare>`, `<Tool>`, `<Tip>`, `<Note for="gallerist">`, `<Steps>`, the update loop | GU1–GU6 |
| `clearer-names.dc.html` | GU0: the frame card today vs renamed (Frame width / depth, WOOD TEXTURE: Texture size, direction, depth, Finish Glossy · Matte) and every other rename | GU0 |

## Guide to-do

Visible changes not yet in the guide, added by Claude Code (CLAUDE.md "Keep the guide current"), cleared by
Claude Design when the article is updated. Format: `date · branch · what changed · article(s)`.

- 2026-12-09 · feat/AR-199-add-artist-guide · GU0 renames (`labels.md`), with the differences in Built notes GU0 and Q-G13–Q-G16 · articles 4, 5, 6, 7
- 2026-12-09 · feat/AR-199-add-artist-guide · Price and edition lock (`docs/price-lock`, P1–P4): Check before you start selling, Ask to change it, This size is on sale, only The Art Room deletes a work on sale · introduction section 7 and "What deleting does"
- 2026-12-11 · feat/AR-200-newsletter-flow · The editor's toolbar has **Sound**: article 9b written and its pictures taken; the **clips** that show the toolbar still need recording again · every article with a clip of the editor

## Owner's answers (2026-12-09)

"Yes for all":
- **Q-G1** `@next/mdx` approved.
- **Q-G2** Guide demo artist + exhibition on the dev database approved, created by `pnpm guide:seed` (Claude Code),
  never by hand (space: a baked one with track lamps and windows; Claude Code proposes which).
- **Q-G3** First-visit card remembered in the browser (the simple option).
- **Q-G4** Screenshots public by URL (demo data only).
- **Q-G5** **Everyone bakes: artists, gallerists and the admin. Only the admin publishes to the public.** Articles 10, 11
  and 13 say exactly this.
- **Q-G6** Clips: yes, in GU6.
- **Q-G7** English only for now.
- **Q-G8** Guide menu icon: Phosphor `BookOpenText` (open book), approved.
- **Q-G10** Deleting a work on sale: **only the admin** can delete it. Once the admin unblocks it, its artist can
  delete it. Built as P4 in `docs/price-lock/README.md`.
- **Q-G11** "Texture", not "Grain", for the frame's wood (`labels.md` updated).
- **Q-G12** The demo uses Enriqueta Ahrensburg's works (*The Memory of Forms*). Owner: "They are beautiful, abstracts,
  no political or sexual content. Perfect for a demo."

## Open questions

- **Q-G9** Deferred to the unique-pieces session (real size in the wall view).

- **Q-G13 · Claude Code → Claude Design** · Shadows › Blur / Spread / Tightness, what each changes (`ShadowDecal.tsx`,
  a soft shadow drawn around each framed work):
  - **Blur** (1–8 cm): how wide the shadow's soft edge is around every work, before depth is added.
  - **Spread** (0.5–3): how much a work's depth (frame or support) widens that edge: edge = Blur + depth × Spread.
  - **Tightness** (0.05–0.8): how dark the shadow is at its darkest (large works reach it, small ones stay lighter).
    It is darkness, not tightness.
  - **Direction** (0–1, not in `labels.md`): where it falls: 0 mostly below the work, 1 evenly all around.
  These four show only in a space that is not baked; Paris, Vienna and Madrid are all baked (`BAKED_SPACES`), so no
  artist sees them today, and in the baked look the bake casts the real shadow (the decal isn't drawn).
  *Meanwhile:* unchanged. **Claude Design 2026-12-10: Edge softness (Sharp · Soft), Softer with depth (Less · More),
  Darkness (Light · Dark), Falls (Below · All around); accessible names "Shadow edge softness", "Shadow softer with
  depth", "Shadow darkness", "Shadow falls".** Built 2026-12-10 (`LightingPanel.tsx`); values and ranges unchanged.
  **Answer (Claude Design, 2026-12-10):** rename all four (labels and `aria-label`s only; section title "Shadows"
  stays, so the labels don't repeat it). Low priority: no artist sees them today, so do it with the next editor pass.
  | Today | New | End labels |
  |---|---|---|
  | Blur | **Edge softness** | Sharp · Soft |
  | Spread | **Softer with depth** | Less · More |
  | Tightness | **Darkness** | Light · Dark |
  | Direction | **Falls** | Below · All around |
  Accessible names: "Shadow edge softness", "Shadow softer with depth", "Shadow darkness", "Shadow falls".
- **Q-G14 · Claude Code → Claude Design** · Monogram › Offset: `labels.md` says "Distance from the text", but the code
  measures from the text box's top or bottom edge (the Position picked), not from the text (`ArtisticText.tsx`,
  `Stencil.tsx`). *Meanwhile:* **Distance from the edge (cm)**. Confirm or rename. **Claude Design 2026-12-10:
  confirmed** (it sits under Position, Top / Bottom, which says which edge). No change.
  **Answer (Claude Design, 2026-12-10):** confirmed, **Distance from the edge (cm)**. It sits right under Position
  (Top / Bottom), which says which edge.
- **Q-G15 · Claude Code → Claude Design** · Video › Proximity distance is not how far it is heard: the video plays (and
  unmutes) while the visitor is closer than this, and pauses past it (`VideoObject.tsx`). How far it is heard is the
  video's own **Sound distance**, the same setting as Sound › Distance. *Meanwhile:* Proximity distance → **Plays
  within**; the video's Sound distance → **Heard from** (as Sound). Confirm or rename. Code facts for article 5 (not
  changed in GU0, labels only): anything typed below 400 cm acts as 4 m in the room (its minimum), and with nothing
  stored the field shows 300 cm while the room uses 5 m. Don't quote a number in the article
  until this is fixed; owner's call whether to fix it. **Claude Design 2026-12-10: confirmed, Plays within then Heard
  from.** The panel already has that order (Spatial sound between them). No change; the 4 m / 5 m question stays the
  owner's. **Owner 2026-12-10: fix it, the field shows exactly what the room does.** Built 2026-12-10:
  `src/lib/videoPlaysWithin.ts` (`playsWithinMeters`: at least 4 m, 5 m with no value), used by the room
  (`VideoObject.tsx`) and the field (`ArtisticVideoPanel.tsx`: shows that number, takes nothing under 400 cm). Playback
  unchanged. Correction: every video row stores a value (column default 3 m, and the client and save routes fill
  3 m), so an untouched video plays from 4 m and now reads 400 cm; 500 cm shows only with no value at all, which no
  saved video has. Article 5 now says "400 cm at least"; `wall-video` re-shot (it read 300).
  **Answer (Claude Design, 2026-12-10):** confirmed, **Plays within** and **Heard from**, in that order in the video
  panel (when it plays, then how far it's heard). The fix of the 400 cm minimum and the 300 cm / 5 m mismatch went to
  the owner the same day.
- **Q-G16 · Claude Code → Claude Design** · Floor plan › Raised is not the height above the floor: it shows only for an
  object stacked on another one's top (gap above that top) or bottom (gap below it), with the hint "above the top" /
  "below the bottom". An object on the floor already reads **Height above the floor** (`FloorInspector.tsx`).
  *Meanwhile:* "Raised" kept. Keep it, or a name such as "Gap" (as the side faces already say)? **Claude Design
  2026-12-10: Gap**, hint kept. Built 2026-12-10 (`FloorInspector.tsx`).
  **Answer (Claude Design, 2026-12-10):** **Gap**, as the side faces already say, keeping today's hint under it
  ("above the top" / "below the bottom"). Accessible name: "Gap from the object below" or "…above", per the face.
- **Q-G17 · Claude Code → owner and Claude Design** · The View panel says "How visitors see the room as they walk",
  but its **Field of view** and **Eye level** never reach visitors once a room is baked: the baked look takes the
  space's own camera, 50° at 1.60 m, the same in Paris, Vienna and Madrid (`spaceLooks.ts`, `ExitTrigger.tsx`). They
  change only the editor's draft view. All three spaces are baked, so for visitors the panel does nothing today.
  *Meanwhile:* article 9 says so in one Note. Owner: hide the panel, let the baked room use these values, or keep it
  as it is? **Owner 2026-12-10: keep it as it is.** Article 9's Note stays; no clip of the panel.
- **Q-G18 · Claude Code → owner** · Article 8 (Objects and the floor plan): the Guide demo has no Object, and Q-G12
  allows only Enriqueta Ahrensburg's works in the guide. Dev's only ready Objects (Trunk, Bust) belong to another
  artist. *Meanwhile:* `floor-objects` (Your Objects, with one ready) stays a gray box; the floor plan and pedestal
  shots are real. Does she have a sculpture or another piece with volume to add to the demo, or should the step stay
  without its picture? **Owner 2026-12-10: copy one of hers from production.** Checked read-only the same day:
  production has no Object at all (hers or anyone's), so there is nothing to copy; the gray box stays. Open again:
  wait for a real Object of hers, or use dev's Trunk or Bust (another artist's, against Q-G12)?

## Questions (history)


- **Q-G1** OK to add `@next/mdx` (and its `@mdx-js/*` packages)? Otherwise articles are TSX.
- **Q-G2** OK to create a **Guide demo** artist and exhibition on the dev database (never shown publicly)? Which space
  should it use (one baked space, ideally with track lamps and windows)?
- **Q-G3** The first-visit card: remember "seen" in the browser (simplest, may show again on a new device) or on the
  user (a small schema change)?
- **Q-G4** Screenshots public by URL (demo data only) or behind sign-in?
- **Q-G5** Who bakes and who publishes, as the guide should say it today: the 2026-12-04 decision (everyone in the
  editor bakes a baked space; the admin publishes) — confirm before article 10–11 are written.
- **Q-G6** Clips (GU6): yes, later, or no?
- **Q-G7** Languages: English only for now?

## Built notes

- **GU0 · Clearer control names** (2026-12-09). Labels, `aria-label`s and end labels only; every value, range, step,
  unit, handler, stored field and condition unchanged.
  - Frame (`PresentationSection.tsx`): Frame width, Frame depth, then the caption **Wood texture** (the wall view's
    group caption style, reused from `PanelGroup`) over Paint the wood, Texture size (Fine · Large), Texture direction,
    Texture depth (Subtle · Deep), Finish (Glossy · Matte). Plastic: Frame width and Frame depth moved up the same way
    (they are shared), then Plastic color and Finish (Glossy · Matte). Mat width / Mat depth, Border width, Depth from
    the wall. The old `aria-label`s ("Frame size", "Passepartout thickness"…) are gone: the new words name themselves.
  - Text: Gap to the border (cm). Monogram: **Distance from the edge (cm)** (Q-G14). Video: **Plays within**, and its
    Sound distance → Heard from (Q-G15). Sound: Heard from.
  - Lighting: Beam width (Narrow · Wide, accessible name "Track lamps beam width"), in every space. Not baked spaces
    only: Daylight direction, Ambient light, Recessed lights brightness / beam width (Narrow · Wide) / reach. Also
    renamed, same reason ("Plafond" is not English): Plafond color → Recessed lights color, and the ceiling light
    choices Plafond lamps → Recessed lights, Track lamps + plafond lamps → Track lamps + recessed lights. Note: the
    baked panel, the only one artists see, calls the same lights **Ceiling lights**.
  - Floor (not baked spaces only): Pattern size (Small · Large), Texture depth (Subtle · Deep), Shine (Matte · Glossy).
  - Kept: Shadows (Q-G13), Floor plan › Raised (Q-G16).
  - End labels checked against the code: frame texture repeat = 2 / size (higher = larger), floor pattern repeat falls
    as the slider rises (larger), roughness 0 = glossy, reflectiveness 1 = glossy, beam = the spot's angle.
  - For the guide: in today's three spaces (all baked) artists never see Daylight direction, Ambient light, the
    Recessed lights sliders, Shadows, or the floor's Pattern size / Texture depth / Shine.
  - Verified: `tsc` and ESLint clean; no e2e or unit test reads the old names; the wall view's Look tab opened
    read-only on the dev database (Madrid, a dark wood frame), the frame card checked against `clearer-names.dc.html`.
- **GU1 · Guide pages, text only** (2026-12-10).
  - Packages: `@next/mdx` and `@mdx-js/loader` (Q-G1). `next.config.mjs` wraps the config in `createMDX`;
    `src/mdx-components.tsx` is the file it requires.
  - Articles are `src/content/guide/*.mdx`. Their metadata is an MDX export, `export const meta = {...}`, not YAML front
    matter: YAML needs `remark-frontmatter`, one more package. Same fields as "Content as MDX files"
    (`content/guide/types.ts`). `content/guide/index.ts` lists the articles and fails the build on a wrong group, date,
    shot, clip or tool. "6 steps" and the search words are read from the file (`outline.ts`), so they can't drift; the
    files are traced into the deployment for the guide's four routes.
  - Pages: `/dashboard/guide` and `/gallerist/guide`, each with `[slug]`. Same components, `viewer` artist or gallerist
    (`<Note for="gallerist">` shows only to gallerists). Not indexed by search engines. An article uses the narrower
    form width.
  - Guide is in both menus' foot (`BookOpenText`, Q-G8), before How it works / Permissions.
  - `editorTools.ts`: the toolbar's and the wall add bar's labels, icons and tooltips, read by the editor and by
    `<Tool>`. Every value is the same as before (compared one by one with the committed `Menu.tsx` and
    `CreatePanel.tsx`).
  - Building blocks (`components/guide/blocks.tsx`): `Steps`/`Step`/`StepMore`, `Tool`, `Shot`, `Compare`, `Tip`,
    `Note`, `Facts`/`Fact`, `Boxes`/`Box`, `OneWork`, `PrintSizes`, `Journey`. Until GU2 a shot or clip is a gray box
    with its name; an unknown id fails the build.
  - Articles written: 0 How The Art Room works (its design is a GU1 board), 3 Moving around, 4 Hanging works on a wall,
    10 Baking the room. Every bold control name was checked against the app. Article 3 has 5 steps, not the design's
    3: Click the floor, Drag, Keys, Open a tool, Exit.
  - Article 0's print sizes are computed from the app's own rules (`sizeBounds`), not typed. The smallest file for a
    print is **2,363 px** on the short side (20 cm at 300 dpi, rounded up); the design says 2,362, which is just under.
    Sizes show as "20.0 × 20.0 cm", the app's usual print-size format.
  - Search: in the browser, over titles, summaries, step titles, headings and the bold control names ("snap" finds
    Hanging works on a wall).
  - Print or save as PDF: the studio menu and frame, the cookie banner, the breadcrumb, the Print button and the Next
    card are hidden in print.
  - Not yet, as planned: the 2-minute tour card (waits for its clip, GU6), "Tell us" / "Out of date? Tell us" (GU5; the
    studio message API is artists only today, gallerists need a way first), markers on shots (GU2). The five steps
    link only to written articles.
  - Verified: `tsc`, ESLint and Prettier clean. As the test artist on dev, every guide page answered 200 with no console
    errors; home, article 0, 3, 4 and 10 checked against the designs; print preview; search. An artist opening
    `/gallerist/guide` lands on `/dashboard`. The gallerist pages were not seen as a gallerist: there is no gallerist
    test sign-in.
- **GU2 · Screenshots and clips** (2026-12-10).
  - Demo works (owner's pick at the start of GU2): Q-G12's The Memory of Forms was not on dev, so it was copied once from
    production (`.superpowers/guide-demo/copy-from-prod.ts`, not committed): production only read, through a
    SELECT-only guard; 93 works and their 191 files (1.2 GB) duplicated under `staging/`; 0 references to a production
    file afterwards. The spec said "copies of works already on the dev database".
  - `pnpm guide:seed` (`scripts/guide/seed.ts`): the Guide demo artist and exhibition, rebuilt from that dev copy with
    fixed ids, so re-running gives the same room. It leaves out empty placeholders (a work with no picture and on no
    wall; production's show holds one, "Image 1"). Result: 92 works, all placed, its bake copied and current (the bake
    record's fingerprint is recomputed for the copy, so no baking was needed for the seed).
  - `pnpm guide:shots [ids…]` and `pnpm guide:clips [ids…]` (`scripts/guide/run.mjs`, `playwright.guide.config.ts`):
    - Installed Chrome on the Mac's GPU (Metal), 1440 × 900 at 2×; a `gpu` step stops the run if WebGL is software.
    - Dev database only (refuses production's URL). Its own `next dev` on port 3003: stop `pnpm dev` first.
    - One sign-in per run (the login limit is 8 per 15 minutes), saved for the run's other steps.
    - Read-only: the browser may only send GET, plus signing in, the editor's lock and presence pings and server
      actions. After every shot and clip the demo exhibition is checked unchanged.
    - States that would need a save are answered in the browser only: "Out of date" (the bake fingerprint), the
      review page's "reviewed" call, the wall view's Save & close. Six works are taken off a wall for the Media
      Library shot, never saved.
    - `GUIDE_PEEK=1` saves a full-window picture of each state to `test-results/guide/peek/`, for checking a crop.
  - Shots: the 19 of GU1's articles, `public/guide/shots/<id>.webp` (quality 86, at most 1,760 px wide; 1.1 MB in all).
    One `src/content/guide/shotData.json` for all of them (size, `v` for the cache, marker points), not one JSON per
    shot. A marker can sit on a control or beside it (`side: 'above' | 'right'…`), so it never covers a word or icon the
    step names. `next.config.mjs` now allows `?v=` on `/guide/shots/**` (`images.localPatterns`); without it
    next/image refuses the URL and the page fails.
  - Clips: `moving-around` (article 3), `hanging-works` (4), `baking` (10); article 6's clip waits for its article
    (GU4). 1440 × 900, 30 fps, about 2 Mbps H.264, 18–19 s, 2.5–4.4 MB each (12 MB with posters, in git, like the Take
    a peek videos). Each has a WebP poster. `src/content/guide/clipData.json` holds size, seconds and `v`.
    - Different from the spec: recorded with Chrome's screencast, not Playwright's video (sharper, and its frames are
      timed), and encoded with a small Swift program (`scripts/guide/encode-clip.swift`, Apple's AVFoundation, built
      on first use with `xcrun swiftc`) instead of ffmpeg: Homebrew's ffmpeg doesn't start on this Mac (missing
      libx265), and no package was added.
    - The cursor is drawn into the page while recording (an arrow and a ring on each click).
    - Hanging works: before recording, one work is taken off the wall (not saved); the clip adds it back from the
      Media Library, types its width, clicks Use image proportions and drags it into its gap. The baking clip starts a
      bake on the demo, shows a few seconds of it, then opens the review page of the demo's existing bake; the bake is
      stopped before it saves.
  - On the page: `GuideClip` shows the poster with a Play button and plays only on a click (muted, looping, never on
    its own, so reduced motion needs nothing more); the button becomes Pause and hides while playing until hovered.
    The hero clip has a caption: "The whole task in 18 seconds. Loops, no sound." (its own length). A clip not yet recorded is still the
    gray box.
  - Bakes run: on the Guide demo exhibition only (owner's OK), about seven started for the bake-running shot and the
    baking clip; every save was refused by the read-only check.
  - Seen in the app while shooting, not changed (not GU2's):
    - Home's "Send us a message" card shows the literal text "[2 working days]".
    - The wall view at 1440 × 900: after Fit, the wall's left end stays under the left panel (the first column of
      works and the Person for scale can't be seen).
    - A work added from the Media Library arrives as a 25 × 25 cm square without its frame; the artist must type the
      size or click Use image proportions. Article 4 doesn't say so yet.
    - The 3D editor's hint says "Click anywhere in the room to move"; a click on the floor far off walks across the
      whole room.
    - The dev console warns "[texture memory] 4 duplicated source(s) wasting ~2900 MB" on the demo exhibition.
    - The demo exhibition has no thumbnail.
  - Verified: every shot looked at on contact sheets and every clip on key-frame sheets. On dev and on a local
    production build (`pnpm build`, `next start`), every guide page opens with no errors of its own (only Vercel's analytics scripts, which exist only on Vercel), shots load through
    next/image, clips play and pause. `tsc`, ESLint and Prettier clean.
- **GU3 · Help in the editor** (2026-12-10).
  - **Help** tool (`Question`) at the toolbar's foot, after a divider (`editorTools.ts`, so `<Tool id="help">` works
    in articles). It opens the Help panel in the tool panels' place: opening any panel closes Help, opening Help
    closes the open panel or the Artwork panel (`dashboardSlice`, as the panels already did).
  - Help explains what was used last (`helpTopic`): the panel last opened, the Hanging tool when turned on, the
    Artwork panel; `editor` until then. A topic no article covers yet shows the `editor` tips (today: Lighting,
    Walls, Windows, Floor, Benches, Panels, View, Artwork).
  - The panel: the topic's name and "The panel (tool) you used last" (or the article's title and "Start here"), its
    article's hero clip (click to play, as in the guide), its tips, the line "What you see here is a draft. **Bake**
    to see the real light." (every topic but Bake: "draft until baked", owner), then "‹article›, step by step",
    "Baking the room", and **Open the full guide**. Every link opens a new tab.
  - Tips live in each article's `meta.help`, keyed by topic: `editor`, `hanging`, `wall`, `lighting`, `walls`,
    `windows`, `floor`, `benches`, `panels`, `view`, `bake`, `artwork` (`types.ts`; a wrong key fails the build).
    Each entry: `step` (the step title a **?** opens; the article's top without it) and `tips` (one line each,
    `**bold**` for control names). Written for articles 3 (`editor`), 4 (`hanging`, `wall`) and 10 (`bake`). For
    Claude Design: a new article adds its topics there; nothing else to wire.
  - The editor's page reads the tips on the server (`content/guide/help.ts`) and passes them down as plain data, so
    no article is loaded in the editor. Gallerists' links go to `/gallerist/guide`, everyone else's to
    `/dashboard/guide`.
  - **?** beside × in a tool panel's header (`editorChrome/HelpLink`), with the tooltip "‹article›, in the guide":
    only where an article covers the panel, so today only Bake (to its step "Open"). The others appear by themselves
    when their articles add `help`. The wall view's **?** sits on the "Editing wall" line (beside the title it cut
    the exhibition's name short) and opens Hanging works on a wall.
  - First-visit card, bottom left beside the toolbar (design's title "New here? Three things to know"; the README
    said "New to the editor?"): three screenshots from the guide (`editor-walk`, `room-hanging-walls`,
    `room-draft`), "Help is always in the toolbar", **Open the guide**. Closed by × or by Open the guide; remembered
    in the browser (Q-G3, `localStorage` `tar.guide.editorIntroSeen`). Over the page, not drawn in the 3D canvas.
    On phones: across the bottom, words only. The guide's own pictures never show it (`scripts/guide/runner.ts`).
  - Not in the Floor plan view (the toolbar isn't there either) or the wall view, which has only its **?**.
  - Article 3: a tip, "Stuck? **Help**, at the foot of the toolbar, has tips for the panel you used last."; reviewed
    2026-12-10. Re-shot the six pictures that show the toolbar's foot or a header with a **?**: `editor-room`,
    `editor-toolbar`, `bake-panel`, `bake-out-of-date`, `wall-save`, `wall-media-library`. The three clips were not
    re-recorded: their moves are unchanged, but their toolbar has no Help yet (owner's call).
  - Two editor tokens: `--editor-toolbar-width` (the toolbar now uses it) and `--editor-card-radius`.
  - Verified: in real-GPU Chrome on the Guide demo, the card on a first visit, closed by ×, still closed after a
    reload; Help following Bake, Lighting (no article yet: the general tips) and Hanging, each link's address; the
    Bake panel's **?** (`#open`) and the wall view's. The 27 one-panel checks pass (`e2e/editor-one-panel.spec.ts`, 9
    new for Help). `tsc`, ESLint, Prettier and `pnpm build` clean. Not seen as a gallerist (no gallerist test
    sign-in): their links are read the same way, with `/gallerist/guide`.
- **GU4 · The other articles** (2026-12-10).
  - Ten articles, each in `src/content/guide/` and registered in `index.ts`: `your-studio` (1),
    `create-an-exhibition` (2), `text-shapes-video-and-sound` (5), `lighting` (6), `walls-floor-and-furniture` (7),
    `objects-and-the-floor-plan` (8), `the-view` (9), `ready-to-publish` (11), and for gallerists
    `working-for-your-artists` (12) and `taking-an-exhibition-to-production` (13). Article 3b stays a step of article 4.
    Every label checked in the code; at most six steps; `reviewed: 2026-12-10`.
  - Help tips (`meta.help`) for the remaining topics: `lighting` (6), `walls`, `windows`, `floor`, `benches`, `panels`
    (7), `view` (9), and `artwork` in article 4 (the Artwork panel: details, **Edit artwork**, move it on its wall).
    So every tool panel now has its **?** and its own Help tips.
  - The guide home's five steps: Create, Light & set up (article 6) and Ready to publish now link to their articles.
  - Where the code differs from this README:
    - Article 2: an exhibition has no dates, and its space can't be changed after it's created (the settings page
      has no space). The settings page's button is **Save changes**; Languages saves on its own, at once.
    - Article 5: a video's or a sound's file is uploaded in Artworks (the video's own empty state says "Upload a
      video via the artwork library"): the wall view's View details form can't take a video file (bug below).
    - Article 6: the lamp picker is numbered tiles, not a plan. **Soft light** shows only in the baked room (the
      editor's draft doesn't use it), and needs no new bake (it isn't in the bake's fingerprint).
    - Article 8: the Object's 3D model is the artist's own **Upload 3D scan** on its page, which The Art Room
      optimizes; the Add artwork dialog still says "We turn it into a 3D model for you" (below). `floor-objects`
      waits for an Object in the demo (Q-G18).
    - Article 9: what visitors see once baked (Q-G17).
    - Article 11: a live show's room stays as published until The Art Room re-publishes (the published snapshot);
      the Languages settings are the exception, read live. Mark ready needs the bake current and checked, and a live
      show needs pending changes.
    - Article 12: "Active now" is the admin's panel; gallerists never see it, so the article leaves it out. A
      gallerist can't take over an exhibition someone else is editing (only admins can).
    - Article 13: Mark ready needs only the light baked and checked; the checklist's other lines don't block it.
  - Pictures: 40 new shots, one waiting (`floor-objects`, `waits` in `shots.ts`: a picture that waits keeps its gray
    box and needs no driver). The `lighting` clip has its driver (`guide.clips.ts`) but isn't in article 6: recorded
    from the room's opening view, the picked lamp's light falls outside it, so only the panel moves. GU6 records it
    facing that lamp's wall; article 6 has no hero until then. The drivers are split by place: `studio.shots.ts`,
    `editor.shots.ts`, `gallerist.shots.ts`, with GU2's in `guide.shots.ts`; `shotKit.ts` lists which file takes
    which picture and shares the hooks and helpers. `pnpm guide:shots` runs every `*.shots.ts`.
  - Two Home pictures show a stage the demo isn't in, through Home's own list answer (`home-ready`: ready to publish;
    `home-live-pending`: published with changes). Dialogs are opened, never confirmed; items added on a wall or the
    floor, a bench switched on, a moved slider stay in the page.
  - Demo gallerist (`DEMO_GALLERIST` in `scripts/guide/demo.ts`, email on `.invalid`): made, or put back, by the
    runner before it signs in as them (`ensureDemoGallerist`, dev database: an active gallerist with no cut, managing
    the demo artist). The runner allows View as (`/api/admin/impersonation`, a cookie and a line in the dev audit
    log). `editor-locked` opens the editor as the demo artist in a second browser first.
  - Sessions are kept between runs in `playwright/.cache/guide/` (ignored): sign-in allows 8 attempts every 15
    minutes per email, and Playwright empties `test-results/guide` at each run.
  - Seen in the app while writing and shooting, not changed (not GU4's):
    - The wall view's View details (ArtworkEditModal) passes no video file handlers: choosing a video file there does
      nothing. Uploading works only in Artworks.
    - A solo artist never sees The Art Room's send-back note: the admin's dialog says they'll see it on their
      dashboard, but the studio doesn't show it and no email is sent. Gallerists see it.
    - A text's **Size (cm)** isn't centimeters: 16 is 4 cm on the wall (400 wall pixels per meter).
    - The Add artwork dialog's Object text: "Want it in the 3D room too? We turn it into a 3D model for you. You can
      ask for that later." The artwork's page asks the artist for a 3D scan.
    - The gallerist "sent back" callout ends "then submit it again" (the button is Mark ready to publish).
    - New Exhibition dialog: Title Case ("New Exhibition", "Exhibition Title", "URL Slug", "Create Exhibition"), the
      literal "your-name" in the address preview, and no accessible name on the dialog.
    - The second-language link in a text's Text tab goes to `settings#exhibition-languages`, an anchor the page
      doesn't have (the panel's id names only its title), so it doesn't scroll to Languages.
    - British "cancelled" in How it works (`src/components/dashboard/HowItWorks/index.tsx`). *Fixed 2026-12-10* with
      every other British spelling in `src/`, `e2e/`, `scripts/` (owner: "DO NOT use british anywhere").
    - Home's "[2 working days]" (GU2) is still there.
    - Any unknown guide address (for an artist, a gallerist article's too) shows Page not found but answers 200, not
      404 (since GU1: the page finds the article after the response has started). Signed-in pages, `noindex`.
  - Checked: type check, ESLint, Prettier, `pnpm build`; on the production build every guide page opens as the demo
    artist and the demo gallerist with every picture loaded and no errors besides Vercel's analytics scripts (only on
    Vercel); artists don't see the gallerist articles.
- **GU5 · Freshness** (2026-12-10).
  - References (`scripts/guide/references.ts`, read from the files, no MDX loaded; `pnpm guide:check` in the
    pre-push hook stops a push when one is broken; no e2e spec, owner 2026-12-10: "we already have way too many"):
    every shot and clip in `shots.ts` is taken (its JSON entry and
    its files) unless it says why it `waits`; no picture file or JSON entry left over; each Help topic in one article
    only, its step one of the article's steps; every `covers` glob matches a file; `reviewed` a real date, not ahead;
    every MDX file registered in `index.ts`. Already refused when an article loads, so the build fails on them: a
    wrong group, date or help topic, an unknown shot, clip or tool. Tools aren't read by the check (the editor's
    icons don't load outside the app).
  - `pnpm guide:check` (`scripts/guide/check.ts`, read-only): the broken references (exits 1), then each article
    whose `covers` files changed in commits after its `reviewed` day (that day counts as reviewed), or have changes
    not committed while it was reviewed before today, with the files, how many commits, and its shots and clip to
    take again. The pre-push hook (`.husky/pre-push`) runs it before the e2e suite: broken references stop the push,
    out-of-date articles are only listed.
  - First run: Baking the room was out of date (GU3 added its panel's **?**, nothing its words say); checked,
    `reviewed: 2026-12-10`. The `lighting` clip now `waits` in `shots.ts` (GU6) instead of a comment.
  - "Something missing or out of date? Tell us" at the end of the guide home, "Out of date? Tell us" beside an
    article's Next (also after the last article): opens the studio's message box in a window, as "Ask us" does,
    prefilled `About the guide article “<title>”: ` (home: `About the guide: `), the cursor after it. It arrives as
    a studio message: an email to The Art Room, Reply-To the sender. Hidden for whoever can't send one (an admin on
    their own account).
  - Gallerists can now send studio messages (`/api/studio/message`): an active gallerist's account is usually an
    artist's too, but one linked from another account may not be. The email then says **Gallerist** and links Admin ›
    Gallerists. The box's who-may-send is one hook, `useStudioMessageSender`.
  - CLAUDE.md "Keep the guide current" already says this (the owner's file); its last line, "Until GU1–GU5 exist, do
    step 4 for every visible change instead", no longer applies. The "Guide" line in each feature README is Claude
    Design's.
  - The box still shows "[2 working days]" (GU2), now also from the guide.
  - Checked: type check, ESLint, Prettier; `e2e/studio-message.spec.ts` (11 of 11, one new: a gallerist's email); `guide:check` caught a hidden picture, a misspelled Help step and an article dated
    back, each put back after. On dev as the demo artist and the demo gallerist: Tell us on the home and an article,
    the window prefilled, no errors (not sent). Not seen as an admin on their own account.
- **GU6 · The remaining clips** (2026-12-10).
  - Three new clips, each its article's hero, by `pnpm guide:clips` like GU2's (real GPU, the Guide demo, nothing
    saved): `text-on-a-wall` (5: a text added from the add bar, written, dragged under the works, Save & close; 19 s),
    `lighting` (6: Room 2 · Lamp 11 picked, turned, switched off and on; 16 s), `display-panel` (7: Room 1 · Panel 1
    switched on, moved across, turned; 20 s). 7.4 MB with posters, in git like GU2's.
  - Which lamp and which room part: a throwaway run measured what each lamp's turn, each bench and each panel changes
    in the room's opening view. Lamp 3 (GU4's try) changes nothing there; the 25th tile lights the near works of the
    long wall, so the clip first turns the view toward that wall (not recorded) and waits for the walking hint to go
    (it stays where the room opened for 9 s). No bench is in that view, so article 7's clip is a display panel.
  - A hero's caption now says what its clip shows ("A display panel switched on, moved and turned, in 20 seconds.
    Loops, no sound."), not "The whole task": articles 5 and 7 show one of their tasks. A Help topic can leave its
    article's clip out (`clip: false`): article 7's walls, windows, floor and benches do; panels keeps it.
  - "Start here" on the guide home (owner 2026-12-10: the articles' own clips, one after another, no new video): the
    card from `guide-home.dc.html`; it plays every article clip in the guide's order (walk, hang, write, light, set
    up, bake: 1:50, "A 2-minute tour"), "2 / 6" on the picture and "Now: <article>" under the title while it plays,
    back to its first picture at the end. A clip recorded for another article joins it by itself. Plays only when
    pressed.
  - `<Clip id="…" />` in the articles' blocks (building-blocks.dc.html), a clip inside the text; not used yet. The
    reference check reads it.
  - Kept, owner 2026-12-10: the three GU2 clips (the toolbar before Help); they're re-recorded when their screens
    change. Waiting: The view (Q-G17) and Objects on the floor plan (Q-G18, no Object in the demo) have no clip.
  - The text clip's text is the add bar's default 25 × 25 cm box: label size, small in the room.
  - No e2e spec (owner 2026-12-10, "we already have way too many"): GU5's `e2e/guide-references.spec.ts` is gone;
    the pre-push hook's `pnpm guide:check` stops a push on a broken reference instead.
  - Checked: type check, ESLint, Prettier, `guide:check`; every clip frame by frame; on dev as the demo artist and
    gallerist: the tour plays, moves to its next chapter by itself, the three heroes and their captions, no errors.
- **On staging (2026-12-11)**, after #429:
  - Staging didn't deploy #429: the lockfile pinned `@next/mdx` at `16.4.6` while `package.json` says `^16.4.6`, and
    Vercel's frozen install refused it. Fixed in the lockfile (d8bd6e88).
  - Owner: the menu's foot was too hidden. **Guide** and **How selling works** (was "How it works") now sit under
    Payouts after a divider, as full-size rows; for gallerists, Guide under their menu. The boards
    (`guide-home.dc.html`, artist-home) still show Guide in the foot.
  - "Your studio" says so; "Working for your artists" reviewed. Re-shot: `studio-menu`, `studio-profile`,
    `studio-sales`, `exhibition-settings`, `studio-viewing-as`, `gallerist-artists`, `gallerist-permissions`,
    `gallerist-exhibitions`, `gallerist-exhibition-status`.
  - Owner, later that day (on AR-200): **What gallerists can do** moved out of the foot too, under Guide, full-size.
    "Working for your artists" says so; re-shot the four `gallerist-*` pictures with the menu.
- **Selling an original** (2026-12-13, docs/unique-sales UQ7, branch `feat/AR-201-unique-sales`):
  - New article 1b, `selling-an-original.mdx`, for artists and gallerists: 6 steps, each with its picture, one tip, one
    note for gallerists. How the commission works is in step 3, two boxes side by side: originals, taken out of the
    price; prints, added on top. **No percentage, in the words or in a picture**: the rate is the owner's setting, so
    `studio.shots.ts` takes it out of what the page reads.
  - "Your studio at a glance" gives up its two parts on originals and points here; "Working for your artists" and "How
    The Art Room works" point here too.
  - Four new pictures (`original-price`, `original-photos`, `original-send`, `original-sent-back`) and
    `artwork-sell-original` taken again. They show a filled-in piece through the page's own read (`originalAt`), like
    `home-ready`: nothing is saved in the demo.
  - The eight articles `guide:check` flagged were checked against what changed in their code since Dec 10: comments,
    spelling, the **?** links and the server only, no screen. `gallerist-mark-ready` taken again: the same picture.
  - "Your studio at a glance" said "0 steps" on its card, with a blank picture: now "Where things are" and Profile.
  - **How selling works** › Unique pieces now says how an original is priced and paid (it said "by inquiry, agreed with
    you one by one").
  - No clip for this article.
  - 2026-12-14: a 7th step, **Sold elsewhere? Switch it off**, with its picture (`original-available`), in place of the
    tip. `original-sent-back` and `gallerist-permissions` taken again (the Status line; a new line for gallerists).
  - 2026-12-14, phase 2 (sales in admin): a note at the end, **When we sell it** (Reserved, Sold, pack when asked, 14
    days, the invoice, the payment). A note and not an 8th step: the artist has no screen for it until phase 3. "Working
    for your artists" has a note on originals in the gallerist's **Sales**. Nothing about a cut where artists read.
  - 2026-12-14, the packing (UQ8): a note on sculptures and works with glass or fragile parts, **How it's packed**. A note
    and not a step: most pieces are never asked. No picture: the pictures show a flat work.
