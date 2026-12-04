import { STAGE_CHIPS, type DisplayStage } from '@/lib/gallerists/stages'

import { StatusPill } from './StatusPill'

/**
 * An exhibition's stage (docs/gallerists G2, Main.dc.html "Exhibition stages"): Draft outline,
 * Submitted info blue, In production amber, Ready green, Published outline with the green dot.
 * The admin's lists and the gallerist's read the same chips (lib/gallerists/stages).
 */
export function StageChip({ stage }: { stage: DisplayStage }) {
  const chip = STAGE_CHIPS[stage]
  return <StatusPill label={chip.label} tone={chip.tone} dot={chip.dot} shape="tag" />
}
