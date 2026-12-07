import { NextResponse } from 'next/server'
import type { Session } from 'next-auth'

import { auth } from '@/auth'
import prisma from '@/lib/prisma'

import { can, roleOf, type ActorLike, type Permission, type Role } from './permissions'
import { LOCKED_MESSAGE, isLockedStage } from './stages'

/**
 * The person behind a request, as the permission rules (./permissions) see them: the real,
 * signed-in user's role, and whom they're viewing as. Server only.
 */
export type Actor = ActorLike & {
  /** The acting account's first name, from the session. */
  name: string
  /** The viewed-as account's full name, or null. */
  asName: string | null
  /**
   * The real, signed-in person, for whatever names who did it: the audit log, edit locks, Active
   * now, the review trail. The actor itself, except while an admin views as a gallerist
   * (`session.admin`): the actor is then HER, so every rule treats the admin exactly as her
   * ("sees exactly what the gallerist sees"), and this is the admin.
   */
  person: { id: string; name: string; userType: string; role: Role }
  /** While an admin views as a gallerist: her full name. Otherwise null. */
  galleristName: string | null
}

export function actorFromSession(session: Session | null): Actor | null {
  if (!session?.user?.id) return null
  const userType = session.user.userType ?? 'general'
  const role = roleOf({ userType, galleristStatus: session.user.galleristStatus })
  const name = session.user.name ?? ''
  const admin = session.admin ?? null
  return {
    id: session.user.id,
    userType,
    role,
    name,
    as: session.impersonating ? { id: session.impersonating.id } : null,
    asName: session.impersonating?.name ?? null,
    person: admin
      ? { id: admin.id, name: admin.name, userType: admin.userType, role: roleOf(admin) }
      : { id: session.user.id, name, userType, role },
    galleristName: admin?.galleristName ?? null,
  }
}

/** An actor for someone acting as themselves, outside a session (a link's upload, an invite's acceptance). */
export const selfActor = (user: {
  id: string
  userType: string
  role: Role
  name: string
}): Actor => ({
  ...user,
  as: null,
  asName: null,
  person: { id: user.id, name: user.name, userType: user.userType, role: user.role },
  galleristName: null,
})

/** Is this an admin viewing as a gallerist (the actor is her, `person` the admin)? */
export const isAdminAsGallerist = (actor: Actor | null) =>
  actor !== null && actor.person.id !== actor.id

/**
 * Whom the real person acted as, as the audit log and the edit locks name it, or null: the account
 * viewed as; for an admin viewing as a gallerist, her, or one of her artists "via" her.
 */
export function actedAs(actor: Actor): { id: string; name: string } | null {
  if (!isAdminAsGallerist(actor)) {
    return actor.as ? { id: actor.as.id, name: actor.asName ?? '' } : null
  }
  const gallerist = actor.galleristName ?? actor.name
  return actor.as
    ? { id: actor.as.id, name: `${actor.asName ?? ''} via ${gallerist}` }
    : { id: actor.id, name: gallerist }
}

/** The real person as an actor of their own (an admin viewing as a gallerist, as the admin). */
export const personActor = (actor: Actor): Actor => ({
  id: actor.person.id,
  userType: actor.person.userType,
  role: actor.person.role,
  name: actor.person.name,
  as: null,
  asName: null,
  person: actor.person,
  galleristName: null,
})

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
  /** Gets a cut (docs/gallerist-cut, the cut switch). Off: nothing about sales on their pages. */
  galleristCutEnabled: boolean
}

/**
 * Whose gallerist pages these are: the signed-in gallerist (even while she views as one of her
 * artists), which is also an admin viewing as a gallerist (the session is then hers: "sees
 * exactly what the gallerist sees"). Null for anyone else: the pages send them away.
 */
export async function getGalleristView(): Promise<{
  actor: Actor
  gallerist: GalleristAccount
} | null> {
  const actor = await getActor()
  if (!actor || actor.role !== 'gallerist') return null

  const gallerist = await prisma.user.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      name: true,
      lastName: true,
      handler: true,
      email: true,
      userType: true,
      profileImageUrl: true,
      galleristStatus: true,
      galleristCutEnabled: true,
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
 * every exhibition-changing route returns then; null when the change may go ahead. Routes use
 * `exhibitionWriteError` (./editLocks), which adds the editing lock (G3).
 */
export function lockedExhibitionError(actor: Actor | null, stage: string): NextResponse | null {
  if (actor?.role === 'admin' || !isLockedStage(stage)) return null
  return NextResponse.json({ error: LOCKED_MESSAGE, code: 'locked' }, { status: 409 })
}
