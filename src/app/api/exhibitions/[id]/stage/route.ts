import { NextResponse, type NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'

import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { loadBakeFingerprint } from '@/lib/bake/loadBakeFingerprint'
import { MARK_READY_BAKE_MESSAGES, bakeGateError } from '@/lib/bake/publishGate'
import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { can, canWorkOnArtist } from '@/lib/gallerists/permissions'
import { moveExhibitionStage } from '@/lib/gallerists/stageEvents'
import { STAGE_MOVES, STAGE_NOTE_MAX, isStageMove } from '@/lib/gallerists/stages'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const AUDIT_ACTION = {
  'mark-ready': 'exhibition.mark-ready',
  'back-to-draft': 'exhibition.back-to-draft',
  'send-back': 'exhibition.send-back',
} as const

/**
 * POST /api/exhibitions/[id]/stage  { move, note? } — one step of the flow (owner, 2026-12-04):
 * `mark-ready` and `back-to-draft` (the artist, their gallerist, an admin), `send-back` (admin, a
 * note is required). Mark ready needs, in a baked space, a current bake someone opened: the check
 * publishing makes, so the admin can publish it as it is. The moves, who may make them and from
 * where are lib/gallerists/stages (STAGE_MOVES). Publishing stays on PUT /api/exhibitions/[id].
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as { move?: unknown; note?: unknown } | null
  if (!body || !isStageMove(body.move)) {
    return NextResponse.json({ error: 'Unknown move.' }, { status: 400 })
  }
  const move = STAGE_MOVES[body.move]
  if (!can(actor.role, move.permission)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const note = typeof body.note === 'string' ? body.note.trim() : ''
  if (note.length > STAGE_NOTE_MAX) {
    return NextResponse.json(
      { error: `Keep it under ${STAGE_NOTE_MAX.toLocaleString('en')} characters.` },
      { status: 400 },
    )
  }
  if (move.note === 'required' && !note) {
    return NextResponse.json(
      { error: 'Write a note so they know what to change.' },
      { status: 400 },
    )
  }

  const { id } = await context.params
  const exhibition = await prisma.exhibition.findUnique({
    where: { id },
    select: {
      id: true,
      mainTitle: true,
      stage: true,
      spaceId: true,
      bake: true,
      published: true,
      hasPendingChanges: true,
      user: { select: { id: true, managedById: true } },
    },
  })
  // A gallerist gets the same answer for someone else's exhibition as for a missing one.
  if (!exhibition || !canWorkOnArtist(actor, exhibition.user)) {
    return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
  }

  if (!move.from.includes(exhibition.stage)) {
    return NextResponse.json(
      {
        error: 'This exhibition has moved on meanwhile. Reload the page.',
        stage: exhibition.stage,
      },
      { status: 409 },
    )
  }

  // A live show with nothing new has nothing to re-publish.
  if (body.move === 'mark-ready' && exhibition.published && !exhibition.hasPendingChanges) {
    return NextResponse.json(
      { error: 'Nothing to publish: no changes since it was published.', code: 'nothing' },
      { status: 409 },
    )
  }
  if (body.move === 'mark-ready' && isBakedSpace(exhibition.spaceId)) {
    const code = bakeGateError(exhibition.bake, await loadBakeFingerprint(id))
    if (code) {
      return NextResponse.json({ error: MARK_READY_BAKE_MESSAGES[code], code }, { status: 409 })
    }
  }

  const moved = await moveExhibitionStage({
    exhibitionId: id,
    from: move.from,
    to: move.to,
    kind: body.move,
    actor,
    note,
  })
  if (!moved) {
    return NextResponse.json(
      { error: 'This exhibition has moved on meanwhile. Reload the page.' },
      { status: 409 },
    )
  }

  await recordAudit(actor, {
    action: AUDIT_ACTION[body.move],
    record: { type: 'exhibition', id, label: exhibition.mainTitle },
    details: { from: exhibition.stage, to: move.to, ...(note && { note }) },
  })

  revalidatePath('/gallerist', 'layout')
  return NextResponse.json({ stage: move.to })
}
