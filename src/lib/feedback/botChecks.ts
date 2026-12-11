import { isFeedbackTokenTimely } from './feedbackToken'

/** The hidden field people never see (components/feedback/Honeypot), filled in. Every public form. */
export const fellForHoneypot = (fields: Record<string, unknown>): boolean =>
  typeof fields.website === 'string' && fields.website.trim() !== ''

/**
 * Visitor feedback's silent bot checks (docs/public-redesign/feedback.md "Bots", layers 1 and 2):
 * the honeypot, then a token this server signed when the form opened, 3 s to a day old. True =
 * drop it and answer like a success.
 */
export function looksLikeBot(
  fields: Record<string, unknown>,
  { now, secret }: { now: number; secret: string | null },
): boolean {
  if (fellForHoneypot(fields)) return true
  return !secret || !isFeedbackTokenTimely(fields.token, now, secret)
}
