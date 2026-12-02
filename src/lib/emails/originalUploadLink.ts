import { Resend } from 'resend'

import { escapeHtml } from '@/utils/escapeHtml'
import { emailButton, emailHeading, emailNotice, emailParagraph } from './components'
import { renderEmailLayout } from './layout'

const resend = new Resend(process.env.RESEND_API_KEY)

export type OriginalUploadLinkArgs = {
  artistName: string
  fromName: string
  artworkTitle: string
  url: string
  message: string | null
  /** "7 December" */
  expiresOn: string
}

/**
 * docs/gallerists G5: the artist's one-time link to upload an artwork's image at full size,
 * without logging in. Pure renderer.
 */
export function renderOriginalUploadLinkEmail(args: OriginalUploadLinkArgs): {
  subject: string
  html: string
} {
  const title = escapeHtml(args.artworkTitle)
  const from = escapeHtml(args.fromName)
  const url = escapeHtml(args.url)

  const body =
    emailHeading('Upload your original') +
    emailParagraph(`Hi ${escapeHtml(args.artistName)},`) +
    emailParagraph(
      `${from} asked for the full-size image of <strong>${title}</strong>. You can upload it here, no login needed:`,
    ) +
    (args.message
      ? emailNotice('info', `<strong>Message from ${from}:</strong> ${escapeHtml(args.message)}`)
      : '') +
    emailButton('Upload the original', url) +
    emailParagraph(
      'Use the largest file you have: TIFF, PNG or high-quality JPEG, not resized or cropped, no watermark. It goes straight to The Art Room&rsquo;s private storage; we make the smaller image visitors see from it, and the original itself is only used for printing your editions.',
    ) +
    emailParagraph(
      `<span style="color:#595959;font-size:13px">This link works once, until ${escapeHtml(args.expiresOn)}: <a href="${url}" style="color:#595959;word-break:break-all">${url}</a></span>`,
    )

  return {
    subject: `Upload your original: ${args.artworkTitle}`,
    html: renderEmailLayout({
      preheader: `${args.fromName} asked for the full-size image of ${args.artworkTitle}`,
      bodyHtml: body,
    }),
  }
}

/** Sends it. Resolves with `{ ok: false }` on failure rather than throwing. */
export async function sendOriginalUploadLinkEmail(
  args: OriginalUploadLinkArgs & { to: string },
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (process.env.SKIP_EMAILS === 'true') {
    return { ok: true, id: 'skipped-e2e' }
  }
  const fromEmail = process.env.FROM_EMAIL || 'contact@theartroom.gallery'
  const { subject, html } = renderOriginalUploadLinkEmail(args)
  try {
    const res = await resend.emails.send({
      from: `The Art Room <${fromEmail}>`,
      to: args.to,
      subject,
      html,
    })
    if (res.error) return { ok: false, error: res.error.message ?? 'resend error' }
    return { ok: true, id: res.data?.id ?? '' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
