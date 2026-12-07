# Studio bake + Ready to publish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Artists and gallerists (viewing as the artist) fully bake and check an exhibition in Draft, then mark it Ready to publish; only the admin publishes.

**Architecture:** The stage rules stay in `src/lib/gallerists/stages.ts` (moves, chips, display) and `production.ts` (who may bake when); one server guard for the bake routes; the stage route gains the bake check for `mark-ready`. UI reads the same rules.

**Tech Stack:** Next.js 16 route handlers, Prisma, React client components, Playwright API specs.

**Spec:** `docs/superpowers/specs/2026-12-04-studio-bake-ready-to-publish-design.md`

## Global Constraints

- No schema change: `ExhibitionStage` keeps `submitted` / `in_production`; `ExhibitionStageEvent.kind` is a string.
- Copy: American spelling; gallerists by name or "they"; "The Art Room", never a person's name.
- Publish / unpublish / Update exhibition / preview links stay `exhibition.publish` / `exhibition.preview-link` (admin).
- e2e on 3001; re-run only failing specs; type check + lint once at the end.

## Review Focus

- An artist of ANOTHER artist's exhibition tries to bake / mark ready → 404 (not 403, same as a missing one).
- A bake started in Draft, saved after the exhibition was marked Ready → refused (409 `stage`).
- Mark ready on a stale bake (room edited after the bake) → 409 with "bake it again".
- Old rows at `submitted` / `in_production` → shown as Ready to publish; admin can publish or send back; artist can take back to draft.
- Admin viewing as a gallerist viewing as an artist bakes → allowed as the gallerist; `bakedBy` = admin.

---

### Task 1: Rules (pure)

**Files:** Modify `src/lib/gallerists/stages.ts`, `src/lib/gallerists/production.ts`, `src/lib/gallerists/permissions.ts`, `src/lib/bake/publishGate.ts`

**Produces:**
- `StageMove = 'mark-ready' | 'back-to-draft' | 'send-back'`; `StageEventKind = StageMove | 'publish' | 'submit' | 'approve' | 'ready' | 'back-to-production'`.
- `STAGE_MOVES['mark-ready'] = { from: ['draft'], to: 'ready', permission: 'exhibition.mark-ready', note: 'optional', label: 'Mark ready to publish' }`;
  `'back-to-draft'`: from `READY_STAGES` (`['ready','submitted','in_production']`) to draft, `exhibition.mark-ready`, optional;
  `'send-back'`: from `READY_STAGES`, `exhibition.review`, required.
- `DisplayStage = 'draft' | 'ready' | 'republish' | 'published'`; `displayStage()` maps any locked stage to `ready`, or `republish` when `published`.
- `STAGE_CHIPS`: Draft (outline), Ready to publish (green), Ready to re-publish (green), Published (outline + dot).
- `LOCKED_MESSAGE` = "This exhibition is marked ready to publish, so it can’t be changed now. Move it back to draft to change it."
- Permissions: `'exhibition.mark-ready'` and `'exhibition.bake'` = admin, gallerist, artist; `'exhibition.submit'` removed; `production` = optimized model + raw download only.
- `bakeClosedReason(exhibition: { stage: string }, role: Role): string | null` — admin: null; else locked stage → "This exhibition is marked ready to publish. Move it back to draft to bake again."
- `MARK_READY_BAKE_MESSAGES: Record<BakeGateError, string>` in publishGate.ts.

### Task 2: Bake routes + edit-mode fields

**Files:** Modify `src/lib/gallerists/productionGate.ts`, the three `src/app/api/exhibitions/[id]/bake/**/route.ts`, `src/app/api/bake-files/[...key]/route.ts` (PUT), `src/app/api/exhibitions/by-url/[url]/route.ts`; Test `e2e/bake-api.spec.ts`, `e2e/bake-visibility.spec.ts`, `e2e/gallerist-production.spec.ts`

**Produces:** `requireBakeAccess(exhibitionId: string): Promise<{ actor: Actor; error: null } | { actor: null; error: NextResponse }>` — 401 signed out; 404 when not `seesOwnerView`; 403 without `exhibition.bake`; 409 `{ code: 'stage' }` from `bakeClosedReason`. `bakedBy = actor.person.id`. Edit mode sends `bakeFingerprint` and `bakeClosed` to every viewer it serves.

- [ ] Specs: the owner artist starts/saves/reviews a bake (200); another artist 404; at `ready` the artist gets 409 `stage`, the admin 200; artist edit-mode reply carries `bakeFingerprint`.

### Task 3: Stage route

**Files:** Modify `src/app/api/exhibitions/[id]/stage/route.ts`, `src/lib/gallerists/auditCatalog.ts`; Test `e2e/gallerist-review.spec.ts` (rewritten)

- `mark-ready` in a baked space runs `bakeGateError(bake, await loadBakeFingerprint(id))` → 409 `{ error: MARK_READY_BAKE_MESSAGES[code], code }`.
- Audit actions `exhibition.mark-ready` ("Marked ready to publish"), `exhibition.back-to-draft` ("Moved back to draft"); old labels kept.
- [ ] Spec: artist marks own ready (with a checked current bake written via prisma), not without one (409 BAKE_REQUIRED / BAKE_STALE / BAKE_UNREVIEWED), never another artist's (404); gallerist as artist; locked for both; back to draft; admin send-back needs a note; artist/gallerist can't publish; admin publish ends at draft.

### Task 4: Bake page + editor

**Files:** Modify `src/components/exhibitions/view/index.tsx`, `src/components/editview/Menu/Menu.tsx`, `src/components/editview/BakePanel/BakePanel.tsx` (+ scss)

- Bake/review pages for any signed-in user the server serves edit mode to (the 404 says no); `bakeClosed` → notice instead of baking.
- Bake tool for every editor user in a baked space; panel warning for non-admins: "Baking runs on your own computer: depending on its processor and graphics card it can take from a few minutes to much longer. Keep the tab open until it finishes."

### Task 5: Admin UI

**Files:** `src/components/admin/exhibitions/AdminExhibitionReview.tsx`, `ExhibitionsList.tsx`, `src/lib/gallerists/stageLine.ts`, `team.ts`, `review.ts`, `src/components/admin/gallerists/AdminGallerists.tsx`, `src/app/api/admin/exhibitions/review-count/route.ts`

- Review page: Ready panel (who marked it, when, their message, light, objects to optimize; Publish / Publish the changes, Open 3D editor, View baked room, Send back to draft); trail Draft → Ready to publish → Published.
- List tab "To publish (n)"; badge counts `READY_STAGES`; gallerist row "1 ready to publish".

### Task 6: Gallerist + studio UI

**Files:** `src/components/gallerist/GalleristExhibitionStatus.tsx`, `ExhibitionList.tsx`, `GalleristPages.tsx`, `PermissionsGuide.tsx`, `src/lib/gallerists/overview.ts`, `src/components/dashboard/index.tsx`, `src/components/dashboard/exhibitions/settings/index.tsx`

- Gallerist status page: Draft = checks incl. light ("Baked and checked" / "Not baked yet" / "Out of date: bake again" / "Baked, open the baked room to check it") + Mark ready to publish; Ready = callout + Back to draft.
- Studio row menu: "Mark ready to publish…" (Draft) / "Back to draft" (Ready), via `StageMoveModal`; chip for Ready.

### Task 7: Docs + verification

- README Built note (G2/G4 change), memory; `tsc`, lint, the touched specs.
