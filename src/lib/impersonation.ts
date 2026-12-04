import { cookies } from 'next/headers'

import { canImpersonate, roleOf } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'

/**
 * Admin impersonation lives in its OWN cookie, never inside the login cookie.
 *
 * It used to ride in the NextAuth JWT, and two bugs came from that:
 *
 *   - Stopping was silently undone. The proxy re-issues the login cookie on
 *     every /admin and /dashboard request, re-encoding whatever token THAT
 *     request carried — so any request still in flight from before a Stop
 *     landed after it and wrote the impersonation back.
 *   - Closing the browser did not end it: the login cookie lasts 30 days.
 *
 * This cookie has exactly one writer (POST/DELETE /api/admin/impersonation),
 * so nothing else can bring it back, and no expiry, so the browser drops it
 * when it closes.
 *
 * It is not signed, and does not need to be: it only NAMES whom the person is
 * viewing as. Every read re-checks the real, logged-in user — it must be the
 * one who set it, and still allowed to view as that account — so a forged or
 * leftover value is simply ignored.
 */
export const IMPERSONATION_COOKIE = 'impersonating'

export const impersonationCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  // No maxAge / expires on purpose: a browser-session cookie.
} as const

/**
 * `actorId:targetId` — the actor is part of the value so it never carries over to another login.
 * An admin viewing as a gallerist who, as her, views as one of her artists:
 * `actorId:galleristId:artistId`.
 */
export const impersonationCookieValue = (actorId: string, ...chain: string[]) =>
  [actorId, ...chain].join(':')

/** What every read and every start of an impersonation loads about the target. */
export const IMPERSONATION_TARGET_SELECT = {
  id: true,
  name: true,
  lastName: true,
  handler: true,
  email: true,
  userType: true,
  galleristStatus: true,
  managedById: true,
} as const

type Target = {
  id: string
  name: string
  lastName: string
  handler: string
  email: string | null
  userType: string
  galleristStatus: string | null
  managedById: string | null
}

/** The gallerist an admin is viewing as: she stands in for the admin (see readImpersonation). */
export type GalleristStandIn = Pick<
  Target,
  'id' | 'name' | 'lastName' | 'handler' | 'email' | 'userType' | 'galleristStatus'
>

export type ImpersonationView = {
  /** The account viewed as (the studio's "Viewing as"), or null. */
  impersonating: { id: string; name: string; handler: string } | null
  /**
   * An admin viewing as a gallerist (docs/gallerists: "they see exactly what the gallerist sees,
   * and can impersonate any artist that gallerist can"): that gallerist. The session then IS her,
   * so every rule in the app treats the admin as her; `impersonating` is one of her artists she
   * views as, or null.
   */
  gallerist: GalleristStandIn | null
}

const NONE: ImpersonationView = { impersonating: null, gallerist: null }

const viewedAs = (target: Target) => ({
  id: target.id,
  name: `${target.name} ${target.lastName}`.trim(),
  handler: target.handler,
})

const findTarget = (id: string): Promise<Target | null> =>
  prisma.user.findUnique({ where: { id }, select: IMPERSONATION_TARGET_SELECT })

/**
 * Whom the logged-in user is viewing as. Called from the session callback, so every
 * `session.impersonating` (and `session.admin`) in the app comes from here.
 *
 * Admins, and since docs/gallerists G1 gallerists (only their own artists). Who may view as whom
 * is `canImpersonate` (lib/gallerists/permissions), asked again on every read: a reassignment or a
 * deactivation ends a gallerist's impersonation on her next request. An admin viewing as an active
 * gallerist is judged as HER for the next level: only her artists, and only while they're hers.
 */
export async function readImpersonation(realUser: {
  id: string
  userType?: string
  galleristStatus?: string | null
}): Promise<ImpersonationView> {
  const role = roleOf(realUser)
  if (role === 'artist') return NONE

  let value: string | undefined
  try {
    value = (await cookies()).get(IMPERSONATION_COOKIE)?.value
  } catch {
    // No request cookies in this context (e.g. the proxy): nothing to read.
    return NONE
  }
  if (!value) return NONE

  const [actorId, firstId, secondId, ...rest] = value.split(':')
  if (actorId !== realUser.id || !firstId || rest.length > 0) return NONE

  const first = await findTarget(firstId)
  if (!first) return NONE
  if (!canImpersonate({ id: realUser.id, userType: realUser.userType ?? 'general', role }, first)) {
    return NONE
  }

  // An admin viewing as an active gallerist becomes her, and may go one level further: as her.
  if (role === 'admin' && roleOf(first) === 'gallerist') {
    const { managedById: _managedBy, ...gallerist } = first
    if (!secondId) return { impersonating: null, gallerist }
    const second = await findTarget(secondId)
    const allowed =
      second !== null &&
      canImpersonate({ id: first.id, userType: first.userType, role: 'gallerist' }, second)
    // An artist no longer hers: back to her own view, as for a gallerist herself.
    return { impersonating: allowed ? viewedAs(second) : null, gallerist }
  }

  // Two levels only ever go through a gallerist an admin is viewing as.
  if (secondId) return NONE
  return { impersonating: viewedAs(first), gallerist: null }
}
