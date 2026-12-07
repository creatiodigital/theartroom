'use client'

import { useCallback, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'

import { useEffectiveUser } from '@/hooks/useEffectiveUser'
import { sessionRole } from '@/lib/gallerists/permissions'
import { useGetUserQuery } from '@/redux/slices/userApi'

import { PROFILE_PATH } from './studioNav'

export type StudioImpersonation = {
  /** The impersonated user's full name. */
  name: string
  /** The card's second line: who is signed in, and where changes go. */
  line: string
  stop: () => Promise<void>
}

/** The impersonation card's line while an admin views as a gallerist, on her pages and in her studio. */
export const ADMIN_AS_GALLERIST_LINE =
  'You’re signed in as an admin. You see what this gallerist sees.'

/**
 * Set while an admin impersonates, else null. The condition and the Stop
 * handler are the old DashboardLayout's, verbatim. Its condition also had
 * `!isAdminArea`, which is always true under /dashboard. The studio never ends
 * an impersonation on its own: only Stop does (and AdminLayout, on an admin page).
 *
 * docs/gallerists: a gallerist viewing as one of her artists; and an admin
 * viewing as a gallerist (the session is then hers), in her own studio or, as
 * her, in one of her artists'. Stop takes one step back: from her artist to her
 * pages, from her own studio to the admin.
 */
export function useStudioImpersonation(): StudioImpersonation | null {
  const { effectiveUser, isImpersonating, realUser, admin, stopImpersonation } = useEffectiveUser()
  const router = useRouter()
  // A gallerist viewing as one of her artists (docs/gallerists G1) goes back to her own home.
  const gallerist = sessionRole({ user: realUser }) === 'gallerist'

  const stop = useCallback(async () => {
    // A gallerist's Stop ends her artist only: an admin viewing as her stays her.
    await stopImpersonation({ onlyArtist: gallerist })
    router.push(gallerist ? '/gallerist' : '/admin/dashboard')
  }, [stopImpersonation, router, gallerist])

  const leave = useCallback(async () => {
    await stopImpersonation()
    router.push('/admin/dashboard')
  }, [stopImpersonation, router])

  if (!isImpersonating && admin) {
    return { name: admin.galleristName, line: ADMIN_AS_GALLERIST_LINE, stop: leave }
  }
  if (!(isImpersonating && effectiveUser)) return null
  const name = effectiveUser.name ?? ''
  const firstName = name.split(' ')[0] || name
  const galleristName = realUser?.name ?? 'yourself'
  const line = admin
    ? `You’re signed in as an admin, viewing as ${galleristName} (gallerist). Changes save to ${firstName}’s account.`
    : gallerist
      ? `You’re signed in as ${galleristName} (gallerist). Changes save to ${firstName}’s account.`
      : 'You’re signed in as an admin. Changes save to this account.'
  return { name, line, stop }
}

export type StudioPerson = {
  name: string
  imageUrl: string | null
  /** The public artist page, or null without a handler. */
  publicHref: string | null
}

/**
 * Who the studio is for (the impersonated artist while impersonating), for the
 * foot of the menu. The photo and the last name come from the user record,
 * through the same RTK query Home already makes (questions.md Q96); until it
 * lands, or if it fails, the session's name.
 */
export function useStudioPerson(): StudioPerson {
  const { data: session } = useSession()
  const { effectiveUser } = useEffectiveUser()
  const id = effectiveUser?.id
  // `currentData`: only ever this user's record, never the previous user's.
  const { currentData: user } = useGetUserQuery(id ?? '', { skip: !id })

  const fullName = user ? `${user.name ?? ''} ${user.lastName ?? ''}`.trim() : ''
  const name = fullName || effectiveUser?.name?.trim() || session?.user?.email || 'Artist'
  const handler = user?.handler || effectiveUser?.handler

  return {
    name,
    imageUrl: user?.profileImageUrl || null,
    publicHref: handler ? `/artists/${handler}` : null,
  }
}

/**
 * Profile saves with plain `fetch`, which RTK never hears about: re-read the
 * user record once on leaving it, so the menu (and Home's greeting) show the
 * new photo, name and URL.
 */
export function useRefreshPersonAfterProfile(pathname: string): void {
  const { effectiveUser } = useEffectiveUser()
  const id = effectiveUser?.id
  const { refetch } = useGetUserQuery(id ?? '', { skip: !id })
  const previous = useRef(pathname)

  useEffect(() => {
    const left = previous.current
    previous.current = pathname
    if (id && left === PROFILE_PATH && pathname !== PROFILE_PATH) void refetch()
  }, [pathname, id, refetch])
}
