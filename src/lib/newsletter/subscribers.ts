import {
  sendNewsletterConfirmEmail,
  sendNewsletterWelcomeEmail,
} from '@/lib/emails/newsletterSignup'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { newLinkToken } from './linkToken'
import { forgetAddressLimits, mayEmailAddress } from './limits'
import { emailsAreOff } from './mail'
import { canReceiveMail } from './mailDomain'
import {
  CONFIRM_DAYS,
  NEWSLETTER_CONSENT_TEXT,
  UNSUBSCRIBED_DAYS,
  type NewsletterSource,
} from './words'

/**
 * The newsletter's list (docs/newsletter N2–N4): asking for a confirmation, confirming,
 * unsubscribing, and the cleanup. Nobody is on it until they click the link in their own inbox.
 *
 * Addresses never reach a log: errors are reported by name and code alone (a database error's
 * message can quote the query's data).
 */

const DAY_MS = 86_400_000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS)

export function reportNewsletterError(stage: string, error: unknown): void {
  const name = error instanceof Error ? error.name : 'unknown'
  const code = (error as { code?: unknown } | null)?.code
  captureError(
    new Error(`Newsletter ${stage}: ${name}${typeof code === 'string' ? ` ${code}` : ''}`),
    {
      flow: 'email',
      stage: `newsletter-${stage}`,
      fingerprint: [`newsletter:${stage}`],
    },
  )
  console.error(`Newsletter ${stage} failed:`, name, typeof code === 'string' ? code : '')
}

/** On the list: asked for, and confirmed. */
export const isSubscribed = async (email: string): Promise<boolean> =>
  (await prisma.newsletterSubscriber.findUnique({ where: { email }, select: { status: true } }))
    ?.status === 'subscribed'

/**
 * Someone typed this address: send it the confirmation email, unless it is already on the list or
 * has had enough of them. It runs after the response (`after()`), which doesn't wait for the email.
 */
export async function requestConfirmation(email: string, source: NewsletterSource): Promise<void> {
  try {
    if (await isSubscribed(email)) return
    if (!emailsAreOff() && !(await canReceiveMail(email))) return
    if (!(await mayEmailAddress(email))) return

    const asked = {
      status: 'pending',
      source,
      consentText: NEWSLETTER_CONSENT_TEXT,
      createdAt: new Date(),
      confirmedAt: null,
      unsubscribedAt: null,
      unsubscribeMethod: null,
      unsubscribedFromIssueId: null,
    } as const
    // Their token stays, so the unsubscribe link in an older email still works.
    await prisma.newsletterSubscriber.updateMany({
      where: { email, status: { not: 'subscribed' } },
      data: asked,
    })
    const row =
      (await prisma.newsletterSubscriber.findUnique({
        where: { email },
        select: { token: true, status: true },
      })) ??
      (await prisma.newsletterSubscriber.create({
        data: { email, token: newLinkToken(), ...asked },
        select: { token: true, status: true },
      }))
    if (row.status !== 'pending') return

    try {
      await sendNewsletterConfirmEmail(email, row.token)
    } catch (error) {
      // Nothing left for that inbox: let them try again at once.
      await forgetAddressLimits(email)
      throw error
    }
  } catch (error) {
    reportNewsletterError('confirmation', error)
  }
}

export type LinkHolder = {
  email: string
  /** `pending` only while its link still works; `expired` covers an unknown or old link. */
  state: 'pending' | 'subscribed' | 'unsubscribed'
}

/** Who a link belongs to; null for an unknown one, or one that was never confirmed in time. */
export async function linkHolder(token: string): Promise<LinkHolder | null> {
  const row = await prisma.newsletterSubscriber.findUnique({
    where: { token },
    select: { email: true, status: true, createdAt: true },
  })
  if (!row) return null
  if (row.status === 'pending' && row.createdAt < daysAgo(CONFIRM_DAYS)) return null
  return { email: row.email, state: row.status }
}

/**
 * The confirmation link was clicked. `joined` is the address the first time (welcome it); a second
 * click is fine and changes nothing.
 */
export async function confirmSubscription(
  token: string,
): Promise<{ ok: true; joined: string | null } | { ok: false }> {
  const { count } = await prisma.newsletterSubscriber.updateMany({
    where: { token, status: 'pending', createdAt: { gte: daysAgo(CONFIRM_DAYS) } },
    data: { status: 'subscribed', confirmedAt: new Date() },
  })
  const row = await prisma.newsletterSubscriber.findUnique({
    where: { token },
    select: { email: true, status: true },
  })
  if (row?.status !== 'subscribed') return { ok: false }
  return { ok: true, joined: count === 1 ? row.email : null }
}

/** Right after joining: the one welcome email. */
export async function welcome(email: string, token: string): Promise<void> {
  try {
    await forgetAddressLimits(email)
    await sendNewsletterWelcomeEmail(email, token)
  } catch (error) {
    reportNewsletterError('welcome', error)
  }
}

export type UnsubscribeMethod = 'page' | 'one_click'

/**
 * Off the list at once; a sending issue skips them from here on. True when the link is somebody's
 * (also a second time). The issue counts it once, by method (N7).
 */
export async function unsubscribe(
  token: string,
  method: UnsubscribeMethod,
  issueSlug: string | null,
): Promise<boolean> {
  const issue = issueSlug
    ? await prisma.newsletterIssue.findUnique({ where: { slug: issueSlug }, select: { id: true } })
    : null
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.newsletterSubscriber.updateMany({
      where: { token, status: { not: 'unsubscribed' } },
      data: {
        status: 'unsubscribed',
        unsubscribedAt: new Date(),
        unsubscribeMethod: method,
        unsubscribedFromIssueId: issue?.id ?? null,
      },
    })
    if (count === 1 && issue) {
      await tx.newsletterIssue.update({
        where: { id: issue.id },
        data:
          method === 'page'
            ? { unsubscribedPage: { increment: 1 } }
            : { unsubscribedOneClick: { increment: 1 } },
      })
    }
    return count === 1 || (await tx.newsletterSubscriber.count({ where: { token } })) === 1
  })
}

/**
 * The privacy policy's promise (N6): an address never confirmed goes after 7 days, an unsubscribed
 * one after 30. Best-effort, from the existing cron; never throws.
 */
export async function cleanupNewsletterList(): Promise<void> {
  try {
    await prisma.newsletterSubscriber.deleteMany({
      where: {
        OR: [
          { status: 'pending', createdAt: { lt: daysAgo(CONFIRM_DAYS) } },
          { status: 'unsubscribed', unsubscribedAt: { lt: daysAgo(UNSUBSCRIBED_DAYS) } },
        ],
      },
    })
  } catch (error) {
    reportNewsletterError('cleanup', error)
  }
}
