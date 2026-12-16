# Public site · Prints page (`/prints`)

Approved by the owner 2026-11-11. Designs: `designs/prints-desktop.dc.html` (artist menu drawn open),
`designs/prints-phone.dc.html`. Light changes; data, admin selection and links stay as today. **No underlines.**

**This page is a selection, not the catalogue.** Many more works can be printed from each exhibition and artist
page, and the page must say so:
- Intro line: *"A selection of prints from our artists. Many more works are available as prints on each exhibition
  and artist page."*
- The count on the filter row reads *"26 selected prints"*.
- A band before the footer, background `#f8f8f6`: heading *"Many more works are available as prints"* (EB Garamond
  34 / 28 phone), line *"This page shows a selection. Almost every work in our exhibitions can be ordered as a print,
  from the exhibition or the artist’s page."*, links **→ Browse exhibitions | → Browse artists**.
- When one artist is chosen in the filter, a line under the filter row: **→ See all prints by {artist}** (artist page).

1. Title **Prints** (EB Garamond 52 / 38) and the intro line above.
2. **Intro block:** the existing banner image (left, 3:2) and on the right: small grey caps *"Fine-art prints"*,
   heading *"Every print, approved and signed by the artist."* (EB Garamond 36 / 28), then the three existing
   paragraphs (lightly edited, no dashes; see the design for the exact text), Lato 16 / 1.75.
3. **Filters** (replace today's two small dropdowns):
   - **As built since 2026-12-16 (owner):** Originals' filter bar (`src/components/artwork/ArtworkFilters/`), with two
     menus, **Artist** and **Edition** (All editions / Limited edition / Open edition). It takes the place of the
     segmented switch below. No Available only here (that one is Originals'), and no visible count.
   - **Artist** menu: 46 px field, background `#f5f5f3`, 1 px `#ececec` border (`#1a1a1a` when open), grey label
     "Artist" then the value, CaretDown light. The open list is a white panel with a soft shadow; the current
     choice has a Check. Options: All artists + each artist with prints here, by last name.
   - **Editions** switch: **All editions / Limited / Open**, a segmented control on the same `#f5f5f3`; the chosen
     segment is white with a hairline shadow. Same filtering as today.
   - The count on the right (*"26 selected prints"*), updated by the filters.
   - Phone: the artist menu and the switch full width, stacked; the count below.
4. **Grid:** 3 columns (2 on phone), framed renders as today. Caption: title in serif italics, the artist, then
   *"2026 · Limited edition"* / *"Open edition"* in grey, and the **Order print** button (README, "Order print").
