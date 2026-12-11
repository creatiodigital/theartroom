import { fellForHoneypot } from '@/lib/feedback/botChecks'

import { isSubscribableEmail, normalizeEmail } from './email'
import { readFormToken } from './formToken'

export type SubscribeValidation =
  /** `nonce`: the form token's random number, to be spent once. */
  | { ok: true; email: string; nonce: string }
  /** Answer as if it succeeded; store and send nothing. */
  | { ok: false; drop: true }
  | { ok: false; drop?: false }

/**
 * The footer form's rules (docs/newsletter N4), pure so they are testable without storing or
 * sending anything: the silent bot checks (the honeypot, then the form's own signed token), then
 * the address itself.
 */
export function validateSubscribe(
  body: unknown,
  { now, secret }: { now: number; secret: string | null },
): SubscribeValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false }
  const fields = body as Record<string, unknown>
  const nonce = secret ? readFormToken(fields.token, now, secret) : null
  if (!nonce || fellForHoneypot(fields)) return { ok: false, drop: true }
  if (typeof fields.email !== 'string') return { ok: false }
  const email = normalizeEmail(fields.email)
  return isSubscribableEmail(email) ? { ok: true, email, nonce } : { ok: false }
}
