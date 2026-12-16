import type { CutKind } from '@/lib/galleristCut/cutMath'
import type { AssignChoices } from '@/lib/gallerists/team'

/** The browser's side of Admin › Team › Gallerists (docs/gallerists G6). Errors come back as text. */

const errorText = async (response: Response, fallback: string) => {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return typeof body?.error === 'string' ? body.error : fallback
}

const post = async (url: string, body: object, fallback: string): Promise<string | null> => {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return response.ok ? null : await errorText(response, fallback)
  } catch {
    return fallback
  }
}

/**
 * An artist's cut (docs/gallerist-cut GC2): `was` is the cut the admin saw (null = no cut set), so
 * a change made meanwhile is refused instead of overwritten. `kind`: on prints or on originals (the
 * super admin's, docs/unique-sales UQ2).
 */
export const setArtistCut = async (
  artistId: string,
  pct: string,
  was: number | null,
  kind: CutKind,
): Promise<string | null> => {
  const fallback = 'The cut could not be saved. Please try again.'
  try {
    const response = await fetch(`/api/admin/gallerist-cuts/${artistId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pct, was, kind }),
    })
    return response.ok ? null : await errorText(response, fallback)
  } catch {
    return fallback
  }
}

/** A gallerist's cut, on or off (docs/gallerist-cut, the cut switch). */
export const setGalleristCut = async (id: string, enabled: boolean): Promise<string | null> => {
  const fallback = 'The cut could not be changed. Please try again.'
  try {
    const response = await fetch(`/api/admin/gallerists/${id}/cut`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    })
    return response.ok ? null : await errorText(response, fallback)
  } catch {
    return fallback
  }
}

/** Who manages these artists; `galleristId` null = The Art Room. */
export const setManagedBy = (artistIds: string[], galleristId: string | null) =>
  post('/api/admin/managed-by', { artistIds, galleristId }, 'The artists could not be moved.')

export type GalleristAction = 'deactivate' | 'reactivate' | 'resend-invite' | 'cancel-invite'

export const galleristAction = (id: string, action: GalleristAction) =>
  post(`/api/admin/gallerists/${id}`, { action }, 'That didn’t work. Please try again.')

/** An account already in the gallery becomes a gallerist now: no invite, no email. */
export const makeGallerist = (userId: string, artistIds: string[] = []) =>
  post(
    `/api/admin/gallerists/${userId}`,
    { action: 'make', artistIds },
    'They couldn’t be made a gallerist. Please try again.',
  )

export const inviteGallerist = (body: {
  name: string
  lastName: string
  email: string
  linkAccountId: string | null
  artistIds: string[]
}) => post('/api/admin/gallerists', body, 'The invite could not be sent.')

export async function fetchAssignChoices(): Promise<AssignChoices | null> {
  try {
    const response = await fetch('/api/admin/managed-by', { cache: 'no-store' })
    return response.ok ? ((await response.json()) as AssignChoices) : null
  } catch {
    return null
  }
}

export type FoundAccount = {
  id: string
  name: string
  lastName: string
  email: string | null
  userType: string
  galleristStatus: string | null
}

export async function lookupAccount(email: string): Promise<FoundAccount | null> {
  try {
    const response = await fetch(
      `/api/admin/gallerists/lookup?email=${encodeURIComponent(email)}`,
      { cache: 'no-store' },
    )
    if (!response.ok) return null
    return ((await response.json()) as { account: FoundAccount | null }).account
  } catch {
    return null
  }
}

/** View as someone (the admin's impersonation), then their home: the gallerist's or the studio. */
export async function viewAs(
  userId: string,
  home: '/gallerist' | '/dashboard',
): Promise<string | null> {
  const failed = await post(
    '/api/admin/impersonation',
    { userId },
    'Couldn’t start viewing as them.',
  )
  if (!failed) window.location.assign(home)
  return failed
}

export const firstNameOf = (full: string) => full.split(/\s+/)[0] || full
