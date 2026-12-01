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

/** `actorId:targetId` — the actor is part of the value so it never carries over to another login. */
export const impersonationCookieValue = (actorId: string, targetId: string) =>
  `${actorId}:${targetId}`

/** What every read and every start of an impersonation loads about the target. */
export const IMPERSONATION_TARGET_SELECT = {
  id: true,
  name: true,
  lastName: true,
  handler: true,
  userType: true,
  galleristStatus: true,
  managedById: true,
} as const

/**
 * Whom the logged-in user is viewing as, or null. Called from the session
 * callback, so every `session.impersonating` in the app comes from here.
 *
 * Admins, and since docs/gallerists G1 gallerists (only their own artists). Who may view as whom
 * is `canImpersonate` (lib/gallerists/permissions), asked again on every read: a reassignment or a
 * deactivation ends a gallerist's impersonation on her next request.
 */
export async function readImpersonation(
  realUserId: string,
  realUserType: string | undefined,
  realGalleristStatus: string | null | undefined,
) {
  const role = roleOf({ userType: realUserType, galleristStatus: realGalleristStatus })
  if (role === 'artist') return null

  let value: string | undefined
  try {
    value = (await cookies()).get(IMPERSONATION_COOKIE)?.value
  } catch {
    // No request cookies in this context (e.g. the proxy): nothing to read.
    return null
  }
  if (!value) return null

  const [actorId, targetId] = value.split(':')
  if (actorId !== realUserId || !targetId) return null

  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: IMPERSONATION_TARGET_SELECT,
  })
  if (!target) return null
  if (!canImpersonate({ id: realUserId, userType: realUserType ?? 'general', role }, target)) {
    return null
  }

  return {
    id: target.id,
    name: `${target.name} ${target.lastName}`.trim(),
    handler: target.handler,
  }
}
