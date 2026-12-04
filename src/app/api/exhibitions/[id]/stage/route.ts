import { NextResponse, type NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'

import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { can, canWorkOnArtist } from '@/lib/gallerists/permissions'
import { moveExhibitionStage } from '@/lib/gallerists/stageEvents'
import { STAGE_MOVES, STAGE_NOTE_MAX, isStageMove } from '@/lib/gallerists/stages'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const AUDIT_ACTION = {
  submit: 'exhibition.submit',
  approve: 'exhibition.approve',
  'send-back': 'exhibition.send-back',
  ready: 'exhibition.ready',
  'back-to-production': 'exhibition.back-to-production',
} as const

/**
 * POST /api/exhibitions/[id]/stage  { move, note? } — one step of the review flow (docs/gallerists
 * G2): `submit` (a gallerist for her artist, or an admin), `approve`, `send-back` (a note is
 * required), `ready`, `back-to-production` (admin only). The moves, who may make them and from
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
