import { Resend } from 'resend'

import { escapeHtml } from '@/utils/escapeHtml'
import { sanitizeLine } from '@/utils/sanitizeLine'

import { EMAIL_BRAND } from './brand'
import {
  emailDetailRows,
  emailDivider,
  emailEyebrow,
  emailHeading,
  emailNotice,
} from './components'
import { renderEmailLayout } from './layout'
import { ADMIN_EMAIL_TO } from './recipients'

const resend = new Resend(process.env.RESEND_API_KEY)

/**
 * An artist's "Send us a message" from the studio (docs/artist-sales/README.md, S4), emailed to the
 * gallery with Reply-To = the artist, so a reply goes straight to them. Nothing is stored.
 */

export type StudioMessageArgs = {
  /** Sanitized, not escaped: the renderer escapes it. */
  message: string
  /** Whose studio it came from; `role` gallerist: an active gallerist (docs/artist-guide GU5). */
  artist: { name: string; email: string; handler: string | null; role?: 'artist' | 'gallerist' }
  /** The admin who sent it while viewing the studio as the artist; null when the artist did. */
  sentBy: { name: string; email: string | null; role?: 'admin' | 'gallerist' } | null
  sentAt: Date
}

export type StudioMessageEmail = {
  to: string
  replyTo: string
  subject: string
  html: string
  text: string
}

/** Where the admin finds the artist: the users list, filtered to artists (no page per artist). */
export const ADMIN_ARTISTS_PATH = '/admin/users?type=artists'
/** Where the admin finds a gallerist: Admin › Gallerists. */
export const ADMIN_GALLERISTS_PATH = '/admin/gallerists'

const madridTime = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date)

const link = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="color:${EMAIL_BRAND.ink}">${escapeHtml(label)}</a>`

/** Pure: the whole email, headers included. No side effects; safe to call from tests. */
export function buildStudioMessageEmail(args: StudioMessageArgs): StudioMessageEmail {
  // A name reaches a header: one line, bounded.
  const isGallerist = args.artist.role === 'gallerist'
  const name =
    sanitizeLine(args.artist.name).slice(0, 120) || (isGallerist ? 'a gallerist' : 'an artist')
  const when = madridTime(args.sentAt)
  const who = isGallerist ? 'Gallerist' : 'Artist'
  const adminUrl = `${EMAIL_BRAND.siteUrl}${isGallerist ? ADMIN_GALLERISTS_PATH : ADMIN_ARTISTS_PATH}`
  const adminLabel = isGallerist ? 'Gallerists in the admin' : 'Artists in the admin'
  const publicUrl = args.artist.handler
    ? `${EMAIL_BRAND.siteUrl}/artists/${encodeURIComponent(args.artist.handler)}`
    : null
  const sentBy = args.sentBy
    ? `${sanitizeLine(args.sentBy.name)}${args.sentBy.email ? ` (${args.sentBy.email})` : ''}, ${args.sentBy.role === 'gallerist' ? 'their gallerist' : 'an admin'} viewing ${isGallerist ? 'the gallerist pages as this gallerist' : 'the studio as this artist'}`
    : null

  const rows = [
    { label: who, value: escapeHtml(name) },
    { label: 'Email', value: link(`mailto:${args.artist.email}`, args.artist.email) },
    { label: 'Sent', value: escapeHtml(when) },
    ...(sentBy ? [{ label: 'Sent by', value: escapeHtml(sentBy) }] : []),
    { label: 'Admin', value: link(adminUrl, adminLabel) },
    ...(publicUrl ? [{ label: 'Public page', value: link(publicUrl, publicUrl) }] : []),
  ]

  const body =
    emailHeading(escapeHtml(`Message from ${name}`)) +
    emailDetailRows(rows) +
    emailDivider() +
    emailEyebrow('Message') +
    emailNotice('info', escapeHtml(args.message).replace(/\n/g, '<br>'))

  const text = [
    `Message from ${name}`,
    '',
    `${who}: ${name}`,
    `Email: ${args.artist.email}`,
    `Sent: ${when}`,
    ...(sentBy ? [`Sent by: ${sentBy}`] : []),
    `Admin: ${adminUrl}`,
    ...(publicUrl ? [`Public page: ${publicUrl}`] : []),
    '',
    args.message,
    '',
  ].join('\n')

  return {
    to: ADMIN_EMAIL_TO,
    replyTo: args.artist.email,
    subject: `Message from ${name}`,
    html: renderEmailLayout({
      preheader: `A message from ${name}, from the studio`,
      bodyHtml: body,
    }),
    text,
  }
}

/** Resolves `{ ok: false }` on failure rather than throwing. */
export async function sendStudioMessageEmail(
  args: StudioMessageArgs,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (process.env.SKIP_EMAILS === 'true') {
    return { ok: true, id: 'skipped-e2e' }
  }

  const fromEmail = process.env.FROM_EMAIL || 'contact@theartroom.gallery'
  const email = buildStudioMessageEmail(args)

  try {
    const res = await resend.emails.send({
      from: `The Art Room <${fromEmail}>`,
      to: email.to,
      replyTo: email.replyTo,
      subject: email.subject,
      html: email.html,
      text: email.text,
    })
    if (res.error) return { ok: false, error: res.error.name ?? 'resend error' }
    return { ok: true, id: res.data?.id ?? '' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.name : 'unknown' }
  }
}
