/**
 * Who may bake an exhibition's light, and when (owner, 2026-12-04;
 * docs/superpowers/specs/2026-12-04-studio-bake-ready-to-publish-design.md). Whoever prepares it
 * (the artist, their gallerist as the artist, the admin) bakes the draft room as often as they
 * like; a bake is the draft's, never what visitors get until the admin publishes. Marked ready, it
 * is locked for them, as every edit is; the admin bakes at any stage. Pure, so client code may
 * import it.
 */

import type { Role } from './permissions'
import { isLockedStage } from './stages'

/** Why `role` can't bake this exhibition now, or null when they can. */
export function bakeClosedReason(exhibition: { stage: string }, role: Role): string | null {
  if (role === 'admin' || !isLockedStage(exhibition.stage)) return null
  return 'This exhibition is marked ready to publish. Move it back to draft to bake again.'
}

/** The draft bake's state, as the status pages and the Bake panel's neighbors say it. */
export type BakeFacts = { baked: boolean; current: boolean; reviewed: boolean } | null

/** Everything Mark ready and publishing need from the light: none in a space that isn't baked. */
export const bakeIsChecked = (bake: BakeFacts) =>
  bake === null || (bake.baked && bake.current && bake.reviewed)

/** "Baked and checked", "Not baked yet", … */
export function bakeStatusLine(bake: BakeFacts): string {
  if (!bake) return 'This space isn’t baked'
  if (!bake.baked) return 'Not baked yet'
  if (!bake.current) return 'Out of date: the room changed since the last bake'
  if (!bake.reviewed) return 'Baked, not checked yet: open the baked room'
  return 'Baked and checked'
}
