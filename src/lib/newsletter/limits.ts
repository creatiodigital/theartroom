import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'

import { getClientIp } from '@/lib/getClientIp'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'

import { FORM_MAX_AGE_MS } from './formToken'
import { inboxOf, networkOf, privateDomainOf } from './inbox'

/**
 * The newsletter form's limits (docs/newsletter N4): per visitor, per inbox (one confirmation
 * every 10 minutes and 3 a day, however the address is spelled) and per private domain, so nobody
 * can flood a stranger's inbox, with a daily cap for the whole site. The limiter keeps a hash of
 * the address, never the address. Without a database nothing goes out.
 */

const MINUTE = 60
const DAY = 86_400
const DOMAIN_DAILY_CAP = 20
const DAILY_CAP = Number(process.env.NEWSLETTER_DAILY_CAP ?? 200)

const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 40)
const keyOf = (email: string) => hash(inboxOf(email))

const SOON = 'newsletter-address'
const TODAY = 'newsletter-address-day'

/** Per visitor: 3 tries a minute and 10 a day, Subscribe and Subscribe again together. */
export async function mayAskToSubscribe(request: NextRequest): Promise<boolean> {
  const key = networkOf(getClientIp(request))
  const minute = await rateLimit({ name: 'newsletter', key, limit: 3, windowSeconds: MINUTE })
  if (!minute.success) return false
  const day = await rateLimit({ name: 'newsletter-day', key, limit: 10, windowSeconds: DAY })
  return day.success
}

/** True the first time a form token is used; it can never be used again. */
export async function spendFormToken(nonce: string): Promise<boolean> {
  const { success } = await rateLimit({
    name: 'newsletter-form',
    key: nonce,
    limit: 1,
    windowSeconds: FORM_MAX_AGE_MS / 1000,
    failClosed: true,
  })
  return success
}

const allows = async (name: string, key: string, limit: number, windowSeconds: number) =>
  (await rateLimit({ name, key, limit, windowSeconds, failClosed: true })).success

/** True when a confirmation may go to this address now; asking counts as one. */
export async function mayEmailAddress(email: string): Promise<boolean> {
  const key = keyOf(email)
  if (!(await allows(SOON, key, 1, 10 * MINUTE))) return false
  if (!(await allows(TODAY, key, 3, DAY))) return false
  const domain = privateDomainOf(email)
  if (domain && !(await allows('newsletter-domain', hash(domain), DOMAIN_DAILY_CAP, DAY))) {
    return false
  }
  if (await allows('newsletter-daily', 'global', DAILY_CAP, DAY)) return true
  // Real people stop getting their email too, so someone has to look.
  captureError(new Error('Newsletter: the daily cap of confirmation emails is spent.'), {
    flow: 'email',
    stage: 'newsletter-daily-cap',
    fingerprint: ['newsletter:daily-cap'],
  })
  return false
}

/**
 * Forget an address's limits: its confirmation never left, or its owner has just confirmed (they
 * may unsubscribe and come back the same day).
 */
export async function forgetAddressLimits(email: string): Promise<void> {
  const key = keyOf(email)
  await prisma.rateLimit.deleteMany({
    where: { key: { in: [`${SOON}:${key}`, `${TODAY}:${key}`] } },
  })
}
