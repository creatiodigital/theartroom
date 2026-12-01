import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { getActor, requirePermission } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canImpersonate } from '@/lib/gallerists/permissions'
import {
  IMPERSONATION_COOKIE,
  IMPERSONATION_TARGET_SELECT,
  impersonationCookieOptions,
  impersonationCookieValue,
} from '@/lib/impersonation'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/**
 * POST /api/admin/impersonation  { userId } — start viewing the site as that user.
 * DELETE /api/admin/impersonation           — stop.
 *
 * The ONLY writer of the impersonation cookie (see lib/impersonation for why
 * it is not part of the login cookie). Admins, and gallerists for the artists
 * they manage (docs/gallerists G1): who may view as whom is `canImpersonate`.
 * Both ends are in the audit log.
 */
export async function POST(request: Request) {
  const { actor, error } = await requirePermission('impersonate')
  if (error) return error

  const body = await request.json().catch(() => null)
  const userId = typeof body?.userId === 'string' ? body.userId : null
  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: IMPERSONATION_TARGET_SELECT,
  })
  // A gallerist gets the same answer for an unknown id as for someone else's artist: she can't
  // tell the two apart, so she can't probe for accounts outside her list.
  if (!target) {
    return actor.role === 'admin'
      ? NextResponse.json({ error: 'User not found' }, { status: 404 })
      : NextResponse.json({ error: 'This user cannot be impersonated' }, { status: 403 })
  }
  if (!canImpersonate(actor, target)) {
    return NextResponse.json({ error: 'This user cannot be impersonated' }, { status: 403 })
  }

  ;(await cookies()).set(
    IMPERSONATION_COOKIE,
    impersonationCookieValue(actor.id, target.id),
    impersonationCookieOptions,
  )

  await recordAudit(
    { ...actor, as: null, asName: null },
    {
      action: 'impersonation.start',
      record: {
        type: target.galleristStatus ? 'gallerist' : 'artist',
        id: target.id,
        label: `${target.name} ${target.lastName}`.trim(),
      },
      details: actor.as ? { switchedFrom: actor.asName } : undefined,
    },
  )
  return new NextResponse(null, { status: 204 })
}

/** Anyone may stop — ending an impersonation never grants anything. */
export async function DELETE() {
  // Read before the cookie goes: the session still names whom they were viewing as.
  const actor = await getActor()
  ;(await cookies()).delete(IMPERSONATION_COOKIE)

  if (actor?.as) {
    const target = await prisma.user.findUnique({
      where: { id: actor.as.id },
      select: { galleristStatus: true },
    })
    await recordAudit(
      { ...actor, as: null, asName: null },
      {
        action: 'impersonation.end',
        record: {
          type: target?.galleristStatus ? 'gallerist' : 'artist',
          id: actor.as.id,
          label: actor.asName,
        },
      },
    )
  }
  return new NextResponse(null, { status: 204 })
}
