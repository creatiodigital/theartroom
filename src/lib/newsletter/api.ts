import { NextResponse, type NextRequest } from 'next/server'

import { isSameOrigin } from '@/lib/sameOrigin'

/** What the newsletter's public routes share (docs/newsletter N4): generic answers, never cached. */

const BODY_LIMIT = 2 * 1024

export const answer = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export const accepted = () => answer({ success: true })
export const refused = (status: number) => answer({ error: 'Invalid request.' }, status)
export const tooMany = () =>
  answer({ error: 'Something went wrong. Please try again later.' }, 429)
export const failed = () => answer({ error: 'Something went wrong. Please try again.' }, 500)

/** A small JSON message from this site's own pages; anything else comes back as the refusal. */
export async function readOwnJson(
  request: NextRequest,
): Promise<{ body: unknown; refusal?: undefined } | { refusal: NextResponse }> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
    return { refusal: refused(415) }
  }
  if (!isSameOrigin(request)) return { refusal: refused(403) }
  if (Number(request.headers.get('content-length') ?? 0) > BODY_LIMIT) {
    return { refusal: refused(413) }
  }
  const raw = await request.text()
  if (raw.length > BODY_LIMIT) return { refusal: refused(413) }
  try {
    return { body: JSON.parse(raw) }
  } catch {
    return { refusal: refused(400) }
  }
}

/** One text field of a message. */
export const fieldOf = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined

/** An issue's slug as a link carries it, or null: only its shape is checked here. */
export const issueSlugOf = (value: unknown): string | null =>
  typeof value === 'string' && /^[a-z0-9-]{1,120}$/.test(value) ? value : null
