import prisma from '@/lib/prisma'

import type { Actor } from './actor'
import type { Stage, StageEventKind } from './stages'

/**
 * The real person's full name and role at the time, for a stage event's "by" line (an admin
 * viewing as a gallerist: the admin).
 */
async function byLine(actor: Actor | null) {
  if (!actor) return { byId: null, byName: 'System', byRole: 'system' }
  const person = await prisma.user.findUnique({
    where: { id: actor.person.id },
    select: { name: true, lastName: true },
  })
  return {
    byId: actor.person.id,
    byName: person ? `${person.name} ${person.lastName}`.trim() : actor.person.name,
    byRole: actor.person.role,
  }
}

/**
 * Move an exhibition to `stage` and write the event, in one transaction (docs/gallerists G2).
 * `from` guards the move: when the stage is no longer `from` (someone else moved it meanwhile),
 * nothing is written and false comes back.
 */
export async function moveExhibitionStage(args: {
  exhibitionId: string
  from: readonly Stage[]
  to: Stage
  kind: StageEventKind
  actor: Actor | null
  note?: string | null
}): Promise<boolean> {
  const by = await byLine(args.actor)
  return prisma.$transaction(async (tx) => {
    const moved = await tx.exhibition.updateMany({
      where: { id: args.exhibitionId, stage: { in: [...args.from] } },
      data: { stage: args.to, stageChangedAt: new Date() },
    })
    if (moved.count === 0) return false
    await tx.exhibitionStageEvent.create({
      data: {
        exhibitionId: args.exhibitionId,
        kind: args.kind,
        stage: args.to,
        note: args.note?.trim() || null,
        ...by,
      },
    })
    return true
  })
}

/** The publish's own event, when publishing ended a round (the stage was not already draft). */
export async function recordPublishEvent(exhibitionId: string, actor: Actor | null) {
  const by = await byLine(actor)
  await prisma.exhibitionStageEvent.create({
    data: { exhibitionId, kind: 'publish', stage: 'draft', ...by },
  })
}
