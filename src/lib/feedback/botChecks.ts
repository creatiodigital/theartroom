import { isFeedbackTokenTimely } from './feedbackToken'

/**
 * The silent bot checks of the public forms (docs/public-redesign/feedback.md "Bots", layers 1 and
 * 2), shared by visitor feedback and the newsletter form: the honeypot, then a token this server
 * signed when the form opened, 3 s to a day old. True = drop it and answer like a success.
 */
export function looksLikeBot(
  fields: Record<string, unknown>,
  { now, secret }: { now: number; secret: string | null },
): boolean {
  if (typeof fields.website === 'string' && fields.website.trim() !== '') return true
  return !secret || !isFeedbackTokenTimely(fields.token, now, secret)
}
