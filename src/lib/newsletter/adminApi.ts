import { NextResponse, type NextRequest } from 'next/server'

import { requireAdminOrAbove } from '@/lib/authUtils'
import { captureError } from '@/lib/observability/captureError'
import { isSameOrigin } from '@/lib/sameOrigin'

/** What the newsletter's admin routes share (docs/newsletter N5): admins only, never cached. */

export const adminAnswer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

/** The refusal for anyone but an admin, and for a change asked for from another site. */
export async function refuseOutsiders(request: NextRequest): Promise<NextResponse | null> {
  if (request.method !== 'GET' && !isSameOrigin(request)) {
    return adminAnswer({ error: 'Invalid request.' }, 403)
  }
  const { error } = await requireAdminOrAbove()
  return error ?? null
}

/** The request's JSON object; null for anything else. */
export async function readObject(request: NextRequest): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null
}

export function adminFailed(stage: string, error: unknown, words: string): NextResponse {
  captureError(error, {
    flow: 'admin',
    stage: `newsletter-${stage}`,
    fingerprint: [`newsletter:admin-${stage}`],
  })
  return adminAnswer({ error: words }, 500)
}
