import { createHmac, timingSafeEqual } from 'node:crypto'

import { feedbackSecret } from '@/lib/feedback/feedbackToken'

/**
 * The confirmation link's second secret. Every email carries the subscriber's token, for
 * unsubscribing; only the confirmation email carries this too. So someone who was forwarded a
 * newsletter can never put its owner back on the list.
 */
export function confirmKey(token: string): string {
  const secret = feedbackSecret()
  if (!secret) throw new Error('Newsletter: no server secret, so no confirmation link.')
  return createHmac('sha256', secret).update(`newsletter-confirm:${token}`).digest('base64url')
}

export function isConfirmKey(token: string, key: unknown): key is string {
  if (typeof key !== 'string') return false
  const expected = Buffer.from(confirmKey(token))
  const given = Buffer.from(key)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
