# Studio bake + Ready to publish (design, approved 2026-12-04)

Owner's words: "as the gallerist is in charge of making sure an exhibition looks good, he will need
to be able to bake an exhibition and preview it. If happy → he will mark it as ready to publish or
ready to re-publish." "The edit 3D scene mode is very draft, not showing the true lighting result.
It will be impossible for him to assess if the changes are ok, unless he bakes." "Both artists and
gallerists will be able to bake … the gallerist OR the artist will mark the exhibition as ready to
publish. It does not matter WHO marked this." "What I don't want is a gallerist going rogue and
publishing non-approved exhibitions."

## Intent

Whoever prepares an exhibition in the studio (the artist, or a gallerist viewing as the artist)
runs real, full bakes as often as they like to judge the light, then hands it to The Art Room as
**Ready to publish**. The admin then publishes it as it is, adjusts it, or re-bakes it.

## Decisions

1. **One flow for every exhibition** (with or without a gallerist): **Draft → Ready to publish →
   Published.** A live show with unpublished changes reads **Ready to re-publish**. Submitted and
   In production leave the flow (the enum values stay; old rows show as Ready to publish).
2. **Draft:** the artist, or their gallerist viewing as them, edits, runs a **full bake** (stored as
   the draft bake; visitors never get it), opens the baked room (that marks the bake checked), as
   many times as needed. Quick bake stays as it is.
3. **Mark ready to publish** (the artist or the gallerist; nobody's role is recorded as different;
   the audit log names the real person). Needs, in a baked space, a current bake someone opened,
   the very check publishing makes, so "publish as it is" always works. Locks the exhibition for
   them (as Submitted did).
4. **Back to draft:** they can take it back while it's Ready and not yet published.
5. **The admin at Ready:** publish (or Update exhibition), edit, re-bake (baking stays open to the
   admin at every stage), or Send back to draft with a note.
6. **Unchanged, admin only:** publish, unpublish, Update exhibition, preview links, raw-scan
   optimization and download. Bakes only ever change the draft bake.
7. **Warning in the Bake panel (not for admins):** the bake runs on their own computer and can take a
   while, depending on its processor and graphics card.

## Calls made by Claude (owner may correct)

- The artist without a gallerist bakes and marks ready too (owner: "an artist could himself be the
  one preparing the exhibition").
- The bake routes keep the stage rule only (Ready = closed for non-admins); a person's edit lock
  doesn't block a bake (a bake doesn't change the room; a change after it makes it stale anyway).
- `bakedBy` = the real person (an admin viewing as a gallerist: the admin).
- Old `submit` / `approve` / `ready` / `back-to-production` events stay in the trail and the audit
  log under their old labels.

## Open (owner to decide, not built)

- Sharing a baked draft by link with someone without a login: the bake preview link already shows
  the draft room with its draft bake; creating one is admin-only (decision 3).
