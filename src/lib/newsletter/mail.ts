import { EMAIL_CONTACT } from '@/lib/emails/brand'

import { oneClickUnsubscribeLink } from './links'

/**
 * Who newsletter email comes from (docs/newsletter, Q-N2): its own address, so it never touches
 * the order emails' standing; replies go to the gallery's usual one.
 */
export const newsletterSender = () => ({
  from: `The Art Room <${process.env.NEWSLETTER_FROM_EMAIL || 'news@theartroom.gallery'}>`,
  replyTo: EMAIL_CONTACT.mail,
})

/** Gmail's and Yahoo's own Unsubscribe button, one tap (RFC 8058). Every email to the list. */
export const unsubscribeHeaders = (token: string, issue?: string) => ({
  'List-Unsubscribe': `<${oneClickUnsubscribeLink(token, issue)}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
})

/** e2e and local runs set SKIP_EMAILS: nothing leaves. */
export const emailsAreOff = () => process.env.SKIP_EMAILS === 'true'
