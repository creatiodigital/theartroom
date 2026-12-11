import { randomBytes } from 'node:crypto'

/** A subscriber's link token: 32 random bytes, as 43 URL-safe characters. Never the row's id. */
export const newLinkToken = () => randomBytes(32).toString('base64url')

/** True for something that could be one, so anything else is refused before a database read. */
export const isLinkToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
