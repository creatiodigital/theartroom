import { sanitizeMultiline } from '@/utils/sanitizeLine'

/**
 * An artist's message from the studio (docs/artist-sales/README.md, S4): one text, nothing else.
 * Pure, so the rule is testable without sending anything. Sanitized before measuring, so padding
 * with control characters can't slip past. A message that is too long says so (the box caps it,
 * so only a pasted or scripted one gets here); anything else wrong is one generic 400.
 */

export const STUDIO_MESSAGE_MAX_LENGTH = 5000

export type StudioMessageValidation =
  | { ok: true; message: string }
  | { ok: false; status: 400; error: string }

const INVALID = { ok: false, status: 400, error: 'Invalid request.' } as const

export const STUDIO_MESSAGE_TOO_LONG = `Your message is too long. Please keep it under ${STUDIO_MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters.`

export function validateStudioMessage(body: unknown): StudioMessageValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return INVALID
  const { message } = body as Record<string, unknown>
  if (typeof message !== 'string') return INVALID
  const clean = sanitizeMultiline(message).trim()
  if (clean.length === 0) return INVALID
  if (clean.length > STUDIO_MESSAGE_MAX_LENGTH) {
    return { ok: false, status: 400, error: STUDIO_MESSAGE_TOO_LONG }
  }
  return { ok: true, message: clean }
}
