import { Resend } from 'resend'

import type { ExhibitionFacts } from '@/lib/newsletter/blocks'
import { currentExhibitions, type ResolvedBlock } from '@/lib/newsletter/issueContent'
import { confirmLink, unsubscribeLink } from '@/lib/newsletter/links'
import { emailsAreOff, newsletterSender, unsubscribeHeaders } from '@/lib/newsletter/mail'
import { escapeHtml } from '@/utils/escapeHtml'

import { EMAIL_BRAND } from './brand'
import { emailButton, emailHeading, emailParagraph } from './components'
import { newsletterNote, newsletterNoteText, renderIssueBody } from './newsletterIssue'
import { renderEmailLayout } from './layout'

/**
 * The newsletter's two fixed emails (docs/newsletter N2): "Confirm your subscription" (double
 * opt-in) and the welcome right after confirming. Errors never carry the address.
 */

const resend = new Resend(process.env.RESEND_API_KEY)

type Rendered = { subject: string; html: string; text: string }

async function send(to: string, email: Rendered, headers?: Record<string, string>) {
  if (emailsAreOff()) return
  const res = await resend.emails.send({ ...newsletterSender(), to, ...email, headers })
  if (res.error) throw new Error(`Resend refused a newsletter email: ${res.error.name}`)
}

export function renderNewsletterConfirmEmail({ confirmUrl }: { confirmUrl: string }): Rendered {
  const ask =
    'Please confirm that you’d like to hear from The Art Room about new exhibitions and artists, and the occasional special announcement.'
  const ignore =
    'If you didn’t ask for this, ignore this email and you won’t hear from us. The link works for 7 days.'
  return {
    subject: 'Confirm your subscription',
    html: renderEmailLayout({
      fluid: true,
      preheader: 'One click to hear about new exhibitions and artists.',
      bodyHtml:
        emailHeading('Confirm your subscription') +
        emailParagraph(ask) +
        emailButton('Confirm subscription', escapeHtml(confirmUrl)) +
        emailParagraph(`<span style="color:${EMAIL_BRAND.muted}">${ignore}</span>`),
    }),
    text: `Confirm your subscription\n\n${ask}\n\n${confirmUrl}\n\n${ignore}\n`,
  }
}

export const sendNewsletterConfirmEmail = (to: string, token: string) =>
  send(to, renderNewsletterConfirmEmail({ confirmUrl: confirmLink(token) }))

export function renderNewsletterWelcomeEmail({
  exhibitions,
  unsubscribeUrl,
}: {
  exhibitions: ExhibitionFacts[]
  unsubscribeUrl: string
}): Rendered {
  const thanks =
    'Thank you for subscribing. We’ll write when there’s a new exhibition or artist, and only then.'
  const now = exhibitions.length
    ? ` Until then, ${exhibitions.length === 1 ? 'here is an exhibition' : 'here are exhibitions'} you can visit today.`
    : ''
  const blocks = exhibitions.map(
    (facts, i): ResolvedBlock => ({ id: `welcome-${i}`, type: 'exhibition', facts }),
  )
  return {
    subject: 'Welcome to The Art Room',
    html: renderEmailLayout({
      fluid: true,
      preheader: thanks,
      bodyHtml:
        emailHeading('Welcome to The Art Room') +
        emailParagraph(thanks + now) +
        renderIssueBody(blocks, 'blank'),
      noteHtml: newsletterNote(unsubscribeUrl),
    }),
    text: `Welcome to The Art Room\n\n${thanks}${now}\n\n${exhibitions
      .map((e) => `${e.title}\n${e.artist}\n${EMAIL_BRAND.siteUrl}${e.href}`)
      .join('\n\n')}\n\n--\n${newsletterNoteText(unsubscribeUrl)}\n`,
  }
}

export async function sendNewsletterWelcomeEmail(to: string, token: string) {
  const exhibitions = await currentExhibitions(3)
  await send(
    to,
    renderNewsletterWelcomeEmail({ exhibitions, unsubscribeUrl: unsubscribeLink(token) }),
    unsubscribeHeaders(token),
  )
}
