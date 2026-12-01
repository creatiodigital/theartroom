import { NextResponse } from 'next/server'
import type { Session } from 'next-auth'

import { auth } from '@/auth'
import prisma from '@/lib/prisma'

import { can, roleOf, type ActorLike, type Permission } from './permissions'
import { LOCKED_MESSAGE, isLockedStage } from './stages'

/**
 * The person behind a request, as the permission rules (./permissions) see them: the real,
 * signed-in user's role, and whom they're viewing as. Server only.
 */
export type Actor = ActorLike & {
  /** The real person's first name, from the session. */
  name: string
  /** The viewed-as account's full name, or null. */
  asName: string | null
}

export function actorFromSession(session: Session | null): Actor | null {
  if (!session?.user?.id) return null
  const userType = session.user.userType ?? 'general'
  return {
    id: session.user.id,
    userType,
    role: roleOf({ userType, galleristStatus: session.user.galleristStatus }),
    name: session.user.name ?? '',
    as: session.impersonating ? { id: session.impersonating.id } : null,
    asName: session.impersonating?.name ?? null,
  }
}

export async function getActor(): Promise<Actor | null> {
  return actorFromSession(await auth())
}

/**
 * The route guard for one permission of the matrix: 401 without a login, 403 when the real
 * person's role doesn't have it (whoever they view as).
 */
export async function requirePermission(
  permission: Permission,
): Promise<
  | { actor: Actor; session: Session; error: null }
  | { actor: null; session: null; error: NextResponse }
> {
  const session = await auth()
  const actor = actorFromSession(session)
  if (!session || !actor) {
    return {
      actor: null,
      session: null,
      error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }
  if (!can(actor.role, permission)) {
    return {
      actor: null,
      session: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    }
  }
  return { actor, session, error: null }
}

/** The JSON 403 every gallerist refusal returns, so the wording stays one. */
export const forbidden = (message = 'Forbidden') =>
  NextResponse.json({ error: message }, { status: 403 })

export type GalleristAccount = {
  id: string
  name: string
  lastName: string
  handler: string
  email: string | null
  userType: string
  profileImageUrl: string | null
}

/**
 * Whose gallerist pages these are: the signed-in gallerist (even while she views as one of her
 * artists), or the gallerist an admin is viewing as ("sees exactly what the gallerist sees").
 * Null for anyone else: the pages send them away.
 */
export async function getGalleristView(): Promise<{
  actor: Actor
  gallerist: GalleristAccount
} | null> {
  const actor = await getActor()
  if (!actor) return null

  let galleristId: string | null = null
  if (actor.role === 'gallerist') galleristId = actor.id
  else if (actor.role === 'admin' && actor.as) galleristId = actor.as.id
  if (!galleristId) return null

  const gallerist = await prisma.user.findUnique({
    where: { id: galleristId },
    select: {
      id: true,
      name: true,
      lastName: true,
      handler: true,
      email: true,
      userType: true,
      profileImageUrl: true,
      galleristStatus: true,
    },
  })
  if (!gallerist || gallerist.galleristStatus !== 'active') return null
  const { galleristStatus: _status, ...account } = gallerist
  return { actor, gallerist: account }
}

/**
 * The owner's view of a record (drafts, unpublished works, the editor's data): the owner, whoever
 * views as them (an admin, or the gallerist who manages them), and admins. The single replacement
 * for the old "session.user.id === owner || admin" checks, which missed a gallerist viewing as
 * her artist.
 */
export function seesOwnerView(actor: Actor | null, ownerId: string): boolean {
  if (!actor) return false
  return actor.role === 'admin' || (actor.as?.id ?? actor.id) === ownerId
}

/**
 * A visitor preview link is the admin's to make and share (decision 3): a gallerist never
 * receives the token, whoever she views as. Everyone else keeps what they received before.
 */
export function withoutPreviewToken<T extends { previewToken?: unknown }>(
  actor: Actor | null,
  row: T,
): T {
  if (actor?.role !== 'gallerist') return row
  const { previewToken: _token, ...rest } = row
  return { ...rest, previewToken: null } as T
}

/** The columns that locate a high-resolution original. */
const ORIGINAL_LOCATION_KEYS = ['originalImageUrl', 'originalUrl'] as const

/**
 * An original's address never leaves the server except for an admin (docs/gallerists G5: only the
 * admin downloads originals). Its size and dimensions stay: "Original received" shows them.
 */
export function withoutOriginalLocation<T extends object>(actor: Actor | null, row: T): T {
  if (actor?.role === 'admin') return row
  const copy = { ...row } as Record<string, unknown>
  for (const key of ORIGINAL_LOCATION_KEYS) {
    if (key in copy) copy[key] = null
  }
  return copy as T
}

/**
 * docs/gallerists G2: an exhibition in a locked stage (submitted, in production, ready) can be
 * changed by an admin only — not its artist, not their gallerist, whoever they view as. The 409
 * every exhibition-changing route returns then; null when the change may go ahead.
 */
export function lockedExhibitionError(actor: Actor | null, stage: string): NextResponse | null {
  if (actor?.role === 'admin' || !isLockedStage(stage)) return null
  return NextResponse.json({ error: LOCKED_MESSAGE, code: 'locked' }, { status: 409 })
}

/** `lockedExhibitionError` for a route that only has the exhibition's id. */
export async function requireUnlockedExhibition(
  exhibitionId: string,
): Promise<NextResponse | null> {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: { stage: true },
  })
  if (!exhibition) return null
  return lockedExhibitionError(await getActor(), exhibition.stage)
}
