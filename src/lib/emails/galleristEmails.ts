import { Resend } from 'resend'

import { escapeHtml } from '@/utils/escapeHtml'
import { emailButton, emailHeading, emailParagraph } from './components'
import { renderEmailLayout } from './layout'

const resend = new Resend(process.env.RESEND_API_KEY)

type Sent = { ok: true; id: string } | { ok: false; error: string }

/** One send, skipped in e2e; resolves `{ ok: false }` rather than throwing. */
async function send(to: string, subject: string, html: string): Promise<Sent> {
  if (process.env.SKIP_EMAILS === 'true') return { ok: true, id: 'skipped-e2e' }
  const fromEmail = process.env.FROM_EMAIL || 'contact@theartroom.gallery'
  try {
    const res = await resend.emails.send({
      from: `The Art Room <${fromEmail}>`,
      to,
      subject,
      html,
    })
    if (res.error) return { ok: false, error: res.error.message ?? 'resend error' }
    return { ok: true, id: res.data?.id ?? '' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

const muted = (html: string) =>
  emailParagraph(`<span style="color:#595959;font-size:13px">${html}</span>`)

/** "Lucía Ferrer", "Lucía Ferrer and Tomás Rivera", "Lucía Ferrer, Tomás Rivera and Nils Berg". */
const nameList = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * docs/gallerists G6, Invite gallerist (admin-gallerist-dialogs §4): a link to set her password;
 * as a gallerist she sees only the artists the admin assigns and the ones she adds. Pure renderer.
 */
export function renderGalleristInviteEmail(args: {
  name: string
  setPasswordUrl: string
  days: number
}): { subject: string; html: string } {
  const url = escapeHtml(args.setPasswordUrl)
  const body =
    emailHeading('You’re invited to The Art Room as a gallerist') +
    emailParagraph(`Hi ${escapeHtml(args.name)},`) +
    emailParagraph(
      'The Art Room has invited you to work with your artists here: their profiles, artworks and exhibitions, and their 3D rooms. You see the artists The Art Room assigns to you and the ones you add yourself.',
    ) +
    emailParagraph('Set your password to start:') +
    emailButton('Set your password', url) +
    muted(
      `This link works for ${args.days} days: <a href="${url}" style="color:#595959;word-break:break-all">${url}</a>`,
    )
  return {
    subject: 'You’re invited to The Art Room as a gallerist',
    html: renderEmailLayout({
      preheader: 'Set your password to start working with your artists',
      bodyHtml: body,
    }),
  }
}

export const sendGalleristInviteEmail = (
  to: string,
  args: Parameters<typeof renderGalleristInviteEmail>[0],
) => {
  const { subject, html } = renderGalleristInviteEmail(args)
  return send(to, subject, html)
}

/**
 * docs/gallerists G6 (admin-gallerist-dialogs §3, §6): "Maria gets a short email" when artists are
 * removed from her or moved to another gallerist; the gallerist who gets artists gets one too, also
 * when the admin assigns them from The Art Room (Q-G19). The artists themselves aren't notified
 * (decision 6). Pure renderer.
 */
export function renderArtistsChangedEmail(args: {
  name: string
  artistNames: string[]
  change: 'removed' | 'added'
  /** 'added': the first name of the admin who assigned them ("Eduardo assigned you 2 artists: …"). */
  by?: string
}): { subject: string; html: string } {
  const names = escapeHtml(nameList(args.artistNames))
  const several = args.artistNames.length > 1
  const count = args.artistNames.length
  const assignedBy = escapeHtml(args.by?.trim() || 'The Art Room')
  const body =
    args.change === 'removed'
      ? emailHeading(several ? 'Artists moved from your list' : 'An artist moved from your list') +
        emailParagraph(`Hi ${escapeHtml(args.name)},`) +
        emailParagraph(
          `${names} ${several ? 'are' : 'is'} no longer among your artists at The Art Room, so you won’t see their profiles, artworks and exhibitions any more. Nothing of theirs was changed or deleted.`,
        ) +
        muted('Questions? Just reply to this email.')
      : emailHeading(several ? 'New artists for you' : 'A new artist for you') +
        emailParagraph(`Hi ${escapeHtml(args.name)},`) +
        emailParagraph(
          `${assignedBy} assigned you ${several ? `${count} artists` : 'an artist'}: ${escapeHtml(args.artistNames.join(', '))}. You’ll find them on your dashboard.`,
        )
  const subject =
    args.change === 'removed'
      ? several
        ? 'Artists moved from your list'
        : `${args.artistNames[0]} moved from your list`
      : several
        ? 'New artists for you at The Art Room'
        : `${args.artistNames[0]} is now one of your artists`
  return {
    subject,
    html: renderEmailLayout({ preheader: subject, bodyHtml: body }),
  }
}

export const sendArtistsChangedEmail = (
  to: string,
  args: Parameters<typeof renderArtistsChangedEmail>[0],
) => {
  const { subject, html } = renderArtistsChangedEmail(args)
  return send(to, subject, html)
}

/**
 * docs/gallerist-cut GC4, Mark paid (decision 16): the one email a gallerist gets about their cuts,
 * when the admin records a month's statement paid. "We paid your November statement: €104.70."
 * Pure renderer.
 */
export function renderStatementPaidEmail(args: {
  name: string
  /** "November" */
  month: string
  /** "€104.70" */
  amount: string
  /** Their Sales page; null leaves the button out. */
  salesUrl: string | null
}): { subject: string; html: string } {
  const month = escapeHtml(args.month)
  const body =
    emailHeading(`We paid your ${month} statement`) +
    emailParagraph(`Hi ${escapeHtml(args.name)},`) +
    emailParagraph(
      `We paid your ${month} statement: <strong>${escapeHtml(args.amount)}</strong>.`,
    ) +
    emailParagraph(
      `It’s your cut of the gallery commission on the prints of your artists whose orders were Done in ${month}. Every sale is on your Sales page.`,
    ) +
    (args.salesUrl ? emailButton('See your sales', escapeHtml(args.salesUrl)) : '') +
    muted('Questions? Just reply to this email.')
  const subject = `We paid your ${args.month} statement: ${args.amount}`
  return {
    subject,
    html: renderEmailLayout({ preheader: subject, bodyHtml: body }),
  }
}

export const sendStatementPaidEmail = (
  to: string,
  args: Parameters<typeof renderStatementPaidEmail>[0],
) => {
  const { subject, html } = renderStatementPaidEmail(args)
  return send(to, subject, html)
}
