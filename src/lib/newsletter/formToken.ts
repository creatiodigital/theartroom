import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * The newsletter form's own signed token (docs/newsletter N4): when the form was opened, and a
 * random number so it works once. A script can't make one, hurry one, keep one or reuse one, and
 * the feedback window's token doesn't work here.
 *
 * Pure apart from node:crypto, so the rules are testable without a server.
 */

export const FORM_MIN_AGE_MS = 3_000
export const FORM_MAX_AGE_MS = 2 * 60 * 60 * 1000

const sign = (body: string, secret: string) =>
  createHmac('sha256', secret).update(`newsletter-form:${body}`).digest('base64url')

/** `{opened at}.{random}.{signature}`. */
export function issueFormToken(now: number, secret: string): string {
  const body = `${now}.${randomBytes(16).toString('base64url')}`
  return `${body}.${sign(body, secret)}`
}

/** The token's random number when it is ours and between 3 seconds and 2 hours old; else null. */
export function readFormToken(token: unknown, now: number, secret: string): string | null {
  if (typeof token !== 'string' || token.length > 100) return null
  const match = /^(\d{10,16})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(token)
  if (!match) return null
  const [, opened, nonce, signature] = match
  const expected = Buffer.from(sign(`${opened}.${nonce}`, secret))
  const given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  const age = now - Number(opened)
  return age >= FORM_MIN_AGE_MS && age <= FORM_MAX_AGE_MS ? nonce : null
}
