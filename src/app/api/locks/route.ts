import { NextResponse, type NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { can } from '@/lib/gallerists/permissions'
import {
  acquireEditLock,
  editingBadges,
  lockTarget,
  peekEditLock,
  releaseEditLock,
  takeOverEditLock,
} from '@/lib/gallerists/editLocks'
import { isLockAction, isLockRecordType } from '@/lib/gallerists/locks'

export const dynamic = 'force-dynamic'

/**
 * POST /api/locks — an editor's lock on one record (docs/gallerists G3):
 * `{ recordType, recordId, action }`, action acquire (also the 15 s heartbeat) | peek | release |
 * take-over (admins only). Answers a LockReply (src/lib/gallerists/locks.ts). Only for records the
 * real person may edit (the owner's view); anything else is 404, as a record that doesn't exist.
 * `release` also comes as a beacon when the tab closes.
 */
export async function POST(request: NextRequest) {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const recordType = body?.recordType
  const recordId = body?.recordId
  const action = body?.action
  if (!isLockRecordType(recordType) || typeof recordId !== 'string' || !isLockAction(action)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  if (action === 'release') {
    await releaseEditLock(actor, recordType, recordId)
    return NextResponse.json({ status: 'free' })
  }
  if (action === 'take-over' && !can(actor.role, 'lock.take-over')) {
    return NextResponse.json({ error: 'Only The Art Room takes over editing.' }, { status: 403 })
  }

  const target = await lockTarget(actor, recordType, recordId)
  if (!target) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  if (action === 'take-over') return NextResponse.json(await takeOverEditLock(actor, target))
  if (action === 'peek') return NextResponse.json(await peekEditLock(actor, target))
  return NextResponse.json(await acquireEditLock(actor, target))
}

/**
 * GET /api/locks?type=exhibition&ids=a,b,c — the "Maria is editing" badges for a list: who else
 * holds a live lock on these records, by id, only on records the viewer may see.
 */
export async function GET(request: NextRequest) {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const type = request.nextUrl.searchParams.get('type')
  const ids = (request.nextUrl.searchParams.get('ids') ?? '').split(',').filter(Boolean)
  if (!isLockRecordType(type)) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  return NextResponse.json({ badges: await editingBadges(actor, type, ids) })
}
