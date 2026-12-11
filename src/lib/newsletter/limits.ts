import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'

import { getClientIp } from '@/lib/getClientIp'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'

/**
 * The newsletter form's limits (docs/newsletter N4): per visitor, and per address (one
 * confirmation every 10 minutes and 3 a day, so nobody can flood a stranger's inbox), with a daily
 * cap for the whole site. The limiter keeps a hash of the address, never the address.
 */

const MINUTE = 60
const DAY = 86_400
const DAILY_CAP = Number(process.env.NEWSLETTER_DAILY_CAP ?? 200)

const keyOf = (email: string) => createHash('sha256').update(email).digest('hex').slice(0, 40)

const SOON = 'newsletter-address'
const TODAY = 'newsletter-address-day'

/** Per visitor: 3 tries a minute and 10 a day, Subscribe and Subscribe again together. */
export async function mayAskToSubscribe(request: NextRequest): Promise<boolean> {
  const key = getClientIp(request)
  const minute = await rateLimit({ name: 'newsletter', key, limit: 3, windowSeconds: MINUTE })
  if (!minute.success) return false
  const day = await rateLimit({ name: 'newsletter-day', key, limit: 10, windowSeconds: DAY })
  return day.success
}

/** True when a confirmation may go to this address now; asking counts as one. */
export async function mayEmailAddress(email: string): Promise<boolean> {
  const key = keyOf(email)
  const soon = await rateLimit({ name: SOON, key, limit: 1, windowSeconds: 10 * MINUTE })
  if (!soon.success) return false
  const today = await rateLimit({ name: TODAY, key, limit: 3, windowSeconds: DAY })
  if (!today.success) return false
  const everyone = await rateLimit({
    name: 'newsletter-daily',
    key: 'global',
    limit: DAILY_CAP,
    windowSeconds: DAY,
  })
  if (!everyone.success) console.error('Newsletter: the daily cap of confirmation emails is spent.')
  return everyone.success
}

/**
 * Forget an address's limits: its confirmation never left, or its owner has just confirmed (they
 * may unsubscribe and come back the same day).
 */
export async function forgetAddressLimits(email: string): Promise<void> {
  const key = keyOf(email)
  await prisma.rateLimit.deleteMany({ where: { key: { in: [`${SOON}:${key}`, `${TODAY}:${key}`] } } })
}
