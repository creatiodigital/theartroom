import { NextRequest, NextResponse } from 'next/server'

import { auth } from '@/auth'
import { sendStudioMessageEmail } from '@/lib/emails/studioMessageAdminNotification'
import { roleOf } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'
import { isSameOrigin } from '@/lib/sameOrigin'
import {
  STUDIO_MESSAGE_MAX_LENGTH,
  validateStudioMessage,
} from '@/lib/studioMessage/validateStudioMessage'

/**
 * "Have a question? Send us a message." (docs/artist-sales/README.md, S4). Signed-in artists, and
 * gallerists (docs/artist-guide GU5: the guide's "Tell us" on their pages); under impersonation it
 * sends as the artist and the email says who sent it. Emails the gallery
 * with Reply-To = the artist; nothing is stored. Safeguards as /api/feedback: same origin (403),
 * JSON (415), a size cap (413), a per-artist limit (429) counted after validation; the message is
 * never in a log, an error or a header.
 */

const BODY_LIMIT = STUDIO_MESSAGE_MAX_LENGTH * 4 + 1024
const TEN_MINUTES = 600
const DAY = 86_400

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const invalid = (status: number) => json({ error: 'Invalid request.' }, status)

export async function POST(request: NextRequest) {
  try {
    if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
      return invalid(415)
    }
    if (!isSameOrigin(request)) return invalid(403)
    if (Number(request.headers.get('content-length') ?? 0) > BODY_LIMIT) return invalid(413)

    const session = await auth()
    if (!session?.user?.id) return json({ error: 'Unauthorized' }, 401)
    const impersonating = session.impersonating ?? null
    const artistId = impersonating?.id ?? session.user.id

    const artist = await prisma.user.findUnique({
      where: { id: artistId },
      select: {
        name: true,
        lastName: true,
        email: true,
        handler: true,
        userType: true,
        galleristStatus: true,
      },
    })
    // A gallerist's account is usually an artist's too, but one linked from another account may
    // not be (docs/gallerists): an active gallerist may write in either case.
    const gallerist = artist?.galleristStatus === 'active'
    if (!artist || (artist.userType !== 'artist' && !gallerist)) {
      return json({ error: 'Forbidden' }, 403)
    }
    if (!artist.email) return json({ error: 'There is no email on your account to reply to.' }, 409)

    const raw = await request.text()
    if (raw.length > BODY_LIMIT) return invalid(413)
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      return invalid(400)
    }
    const result = validateStudioMessage(body)
    if (!result.ok) return json({ error: result.error }, result.status)

    // Per artist (impersonating admins count against the artist they are viewing as), and only a
    // message that can be sent counts: a refused one never uses up the artist's tries.
    const tooMany = () => json({ error: 'Too many messages. Please try again later.' }, 429)
    const perTen = await rateLimit({
      name: 'studio-message',
      key: artistId,
      limit: 5,
      windowSeconds: TEN_MINUTES,
    })
    if (!perTen.success) return tooMany()
    const perDay = await rateLimit({
      name: 'studio-message-day',
      key: artistId,
      limit: 30,
      windowSeconds: DAY,
    })
    if (!perDay.success) return tooMany()

    const sent = await sendStudioMessageEmail({
      message: result.message,
      artist: {
        name: `${artist.name} ${artist.lastName}`.trim(),
        email: artist.email,
        handler: artist.handler,
        role: gallerist ? 'gallerist' : 'artist',
      },
      // The real sender: an admin (also while viewing as a gallerist, in her studio or as her in
      // one of her artists'), or (docs/gallerists) the gallerist who manages this artist.
      sentBy: session.admin
        ? { name: session.admin.name || 'An admin', email: session.admin.email, role: 'admin' }
        : impersonating
          ? {
              name: session.user.name ?? 'An admin',
              email: session.user.email ?? null,
              role: roleOf(session.user) === 'gallerist' ? 'gallerist' : 'admin',
            }
          : null,
      sentAt: new Date(),
    })
    if (!sent.ok) {
      // The failure's kind only, never the text.
      console.error('Studio message: the email to the gallery failed:', sent.error)
      return json({ error: 'Your message could not be sent. Please try again.' }, 502)
    }

    return json({ success: true })
  } catch (error) {
    // The error's kind only: a database error's message can quote the query's data.
    const code = (error as { code?: unknown })?.code
    console.error(
      'Error sending a studio message:',
      error instanceof Error ? error.name : 'unknown',
      typeof code === 'string' ? code : '',
    )
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
}
