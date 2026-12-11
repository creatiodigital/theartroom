import { looksLikeBot } from '@/lib/feedback/botChecks'

import { isSubscribableEmail, normalizeEmail } from './email'

export type SubscribeValidation =
  | { ok: true; email: string }
  /** Answer as if it succeeded; store and send nothing. */
  | { ok: false; drop: true }
  | { ok: false; drop?: false }

/**
 * The footer form's rules (docs/newsletter N4), pure so they are testable without storing or
 * sending anything: the feedback form's silent bot checks, then the address itself.
 */
export function validateSubscribe(
  body: unknown,
  { now, secret }: { now: number; secret: string | null },
): SubscribeValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false }
  const fields = body as Record<string, unknown>
  if (looksLikeBot(fields, { now, secret })) return { ok: false, drop: true }
  if (typeof fields.email !== 'string') return { ok: false }
  const email = normalizeEmail(fields.email)
  return isSubscribableEmail(email) ? { ok: true, email } : { ok: false }
}
