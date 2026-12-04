import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { sendOriginalUploadLinkEmail } from '@/lib/emails/originalUploadLink'
import { getActor, seesOwnerView, type Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { can } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import { fullNameOf } from '@/lib/originals/masters'
import {
  UPLOAD_LINK_DAYS,
  UPLOAD_LINK_MESSAGE_MAX,
  cancelUploadLinks,
  hashUploadToken,
  isUploadTokenShape,
  newUploadToken,
  openUploadLink,
  uploadLinkUrl,
} from '@/lib/originals/uploadLinks'
import prisma from '@/lib/prisma'

/**
 * The artist's upload link for one artwork (docs/gallerists G5, originals-states §4–5).
 *  - GET: the open link, if any (who sent it, to whom, until when). Whoever sees the artwork's
 *    editor.
 *  - POST `{ sentTo?, message?, token? }`: a new link (the previous one is canceled), emailed when
 *    `sentTo` is given; with the `token` of the link this page just made, that same link is sent
 *    instead of a new one. Admin, or a gallerist as one of her artists.
 *  - DELETE: Cancel link.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function load(id: string) {
  const actor = await getActor()
  const artwork = await prisma.artwork.findUnique({
    where: { id },
    select: { id: true, title: true, userId: true, user: { select: { name: true } } },
  })
  // Someone else's artwork answers like a missing one.
  if (!actor || !artwork || !seesOwnerView(actor, artwork.userId)) return null
  return { actor, artwork }
}

const notFound = () => NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const mayLink = (actor: Actor) => can(actor.role, 'original.upload-link')

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const loaded = await load((await context.params).id)
  if (!loaded) return notFound()
  return NextResponse.json({ link: await openUploadLink(loaded.artwork.id) })
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const loaded = await load((await context.params).id)
    if (!loaded) return notFound()
    const { actor, artwork } = loaded
    if (!mayLink(actor)) return forbidden()

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const sentTo = typeof body.sentTo === 'string' ? body.sentTo.trim() : ''
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (sentTo && (sentTo.length > 254 || !EMAIL_RE.test(sentTo))) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
    }
    if (message.length > UPLOAD_LINK_MESSAGE_MAX) {
      return NextResponse.json(
        { error: `Keep the message under ${UPLOAD_LINK_MESSAGE_MAX} characters.` },
        { status: 400 },
      )
    }

    // The link this page just made (Copy, then Send): send that one rather than a new one.
    const existing = isUploadTokenShape(body.token)
      ? await prisma.originalUploadLink.findFirst({
          where: {
            artworkId: artwork.id,
            tokenHash: hashUploadToken(body.token),
            usedAt: null,
            canceledAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        })
      : null

    // The real person (an admin viewing as a gallerist: the admin): the artist reads this name.
    const createdByName = await fullNameOf(actor.person.id, actor.person.name)
    let token: string
    if (existing && isUploadTokenShape(body.token)) {
      token = body.token
      await prisma.originalUploadLink.update({
        where: { id: existing.id },
        data: { sentTo: sentTo || null, message: message || null },
      })
    } else {
      token = newUploadToken()
      await cancelUploadLinks(artwork.id)
      await prisma.originalUploadLink.create({
        data: {
          artworkId: artwork.id,
          tokenHash: hashUploadToken(token),
          createdById: actor.person.id,
          createdByName,
          sentTo: sentTo || null,
          message: message || null,
          expiresAt: new Date(Date.now() + UPLOAD_LINK_DAYS * 24 * 60 * 60 * 1000),
        },
      })
    }

    const url = uploadLinkUrl(request.nextUrl.origin, token)
    const link = await openUploadLink(artwork.id)
    let emailFailed = false
    if (sentTo && link) {
      const sent = await sendOriginalUploadLinkEmail({
        to: sentTo,
        artistName: artwork.user.name,
        fromName: createdByName,
        artworkTitle: artwork.title ?? 'your artwork',
        url,
        message: message || null,
        expiresOn: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(
          new Date(link.expiresAt),
        ),
      })
      emailFailed = !sent.ok
      if (!sent.ok) {
        captureError(new Error(sent.error), {
          flow: 'email',
          stage: 'original-upload-link',
          level: 'warning',
        })
      }
    }

    await recordAudit(actor, {
      action: 'original.upload-link',
      record: { type: 'artwork', id: artwork.id, label: artwork.title },
      details: sentTo ? { sentTo } : {},
    })

    return NextResponse.json({ url, link, emailFailed })
  } catch (error) {
    console.error('[POST /api/artworks/[id]/upload-link] error:', error)
    captureError(error, { flow: 'upload', stage: 'original-upload-link', level: 'error' })
    return NextResponse.json({ error: 'The link could not be made.' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const loaded = await load((await context.params).id)
  if (!loaded) return notFound()
  const { actor, artwork } = loaded
  if (!mayLink(actor)) return forbidden()
  const canceled = await cancelUploadLinks(artwork.id)
  if (canceled.count > 0) {
    await recordAudit(actor, {
      action: 'original.upload-link-cancel',
      record: { type: 'artwork', id: artwork.id, label: artwork.title },
    })
  }
  return new NextResponse(null, { status: 204 })
}
