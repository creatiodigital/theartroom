import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { inviteGallerist, normalizeEmail } from '@/lib/gallerists/management'
import { loadGallerists } from '@/lib/gallerists/team'
import { captureError } from '@/lib/observability/captureError'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Admin › Team › Gallerists (docs/gallerists G6): the list. */
export async function GET() {
  const { actor, error } = await requirePermission('gallerist.manage')
  if (error) return error
  return NextResponse.json(await loadGallerists(actor.id))
}

/**
 * Invite gallerist: `{ name, lastName, email, linkAccountId?, artistIds? }`. An existing account
 * with that email is linked only when `linkAccountId` names it (the dialog shows it first).
 */
export async function POST(request: NextRequest) {
  const { actor, error } = await requirePermission('gallerist.manage')
  if (error) return error
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const email = normalizeEmail(body.email)
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
    }
    const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 100) : '')
    const result = await inviteGallerist({
      actor,
      name: text(body.name),
      lastName: text(body.lastName),
      email,
      linkAccountId: typeof body.linkAccountId === 'string' ? body.linkAccountId : null,
      artistIds: Array.isArray(body.artistIds)
        ? body.artistIds.filter((id): id is string => typeof id === 'string')
        : [],
      origin: request.nextUrl.origin,
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ id: result.id })
  } catch (err) {
    console.error('[POST /api/admin/gallerists] error:', err)
    captureError(err, { flow: 'admin', stage: 'gallerist-invite', level: 'error' })
    return NextResponse.json({ error: 'The invite could not be sent.' }, { status: 500 })
  }
}
