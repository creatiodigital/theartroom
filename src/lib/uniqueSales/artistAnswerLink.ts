import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * The links in the artist's "is it still available?" email (docs/unique-sales UQ18): no login, so
 * the link itself says which sale and which ask, signed by the server. A new ask makes the old links
 * useless; the deadline and the answer are the sale's, checked by the route. The link only opens a
 * page: the answer is sent from there, so a mail scanner opening it answers nothing.
 *
 * Pure apart from node:crypto, so the rules are testable without a server.
 */

const sign = (saleId: string, askedAt: number, secret: string) =>
  createHmac('sha256', secret).update(`unique-sale-answer:${saleId}:${askedAt}`).digest('base64url')

/** `{saleId}.{askedAt in ms}.{signature}`. */
export function signAnswerToken(saleId: string, askedAt: Date, secret: string): string {
  return `${saleId}.${askedAt.getTime()}.${sign(saleId, askedAt.getTime(), secret)}`
}

const TOKEN = /^([0-9a-f-]{36})\.(\d{12,15})\.([A-Za-z0-9_-]{43})$/

/** The sale and the ask a token names, or null for anything this server didn't sign. */
export function readAnswerToken(
  token: unknown,
  secret: string,
): { saleId: string; askedAt: number } | null {
  if (typeof token !== 'string' || token.length > 120) return null
  const match = TOKEN.exec(token)
  if (!match) return null
  const [, saleId, asked, signature] = match
  const askedAt = Number(asked)
  const expected = Buffer.from(sign(saleId, askedAt, secret))
  const given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return { saleId, askedAt }
}
