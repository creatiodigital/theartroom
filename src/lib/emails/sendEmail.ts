import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

export type Sent = { ok: true; id: string } | { ok: false; error: string }

export type Attachment = { filename: string; content: Buffer }

/** One send, skipped in e2e; resolves `{ ok: false }` rather than throwing. */
export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  attachments: Attachment[] = [],
): Promise<Sent> {
  if (process.env.SKIP_EMAILS === 'true') return { ok: true, id: 'skipped-e2e' }
  const fromEmail = process.env.FROM_EMAIL || 'contact@theartroom.gallery'
  try {
    const res = await resend.emails.send({
      from: `The Art Room <${fromEmail}>`,
      to,
      subject,
      html,
      ...(attachments.length > 0 && { attachments }),
    })
    if (res.error) return { ok: false, error: res.error.message ?? 'resend error' }
    return { ok: true, id: res.data?.id ?? '' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
