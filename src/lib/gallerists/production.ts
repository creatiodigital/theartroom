/**
 * The production stage's rules (docs/gallerists G4): the admin's technical finishing between
 * "Approved" and "Ready", on their own machine and scripts: optimizing raw 3D scans and baking
 * the light. Pure, so client code may import it.
 */

import type { Stage } from './stages'

/** The owner of an exhibition, as far as the review flow is concerned. */
export type FlowOwner = { managedById: string | null; galleristStatus: string | null }

/**
 * The exhibition goes through the review flow (G2): its artist has a gallerist, or is one. Every
 * other exhibition keeps today's flow, where the admin works on it at any time.
 */
export const inGalleristFlow = (owner: FlowOwner) =>
  !!owner.managedById || owner.galleristStatus === 'active'

/** The one stage where the light is baked, for an exhibition in the review flow. */
export const BAKE_STAGE: Stage = 'in_production'

/**
 * Light baking is the admin's, and only In production for an exhibition in the review flow: a
 * bake of a draft would be undone by the next edit, and a ready one is done (Back to production
 * reopens it). Null = baking is open.
 */
export function bakeClosedReason(exhibition: { stage: string; user: FlowOwner }): string | null {
  if (!inGalleristFlow(exhibition.user) || exhibition.stage === BAKE_STAGE) return null
  return exhibition.stage === 'ready'
    ? 'This exhibition is ready. Move it back to production to bake again.'
    : 'Bake once the exhibition is in production: approve it on its Review and production page first.'
}
