import { sanitizeMultiline } from '@/utils/sanitizeLine'

/**
 * An artist's message from the studio (docs/artist-sales/README.md, S4): one text, nothing else.
 * Pure, so the rule is testable without sending anything. Sanitized before measuring, so padding
 * with control characters can't slip past. One generic 400 for anything wrong.
 */

export const STUDIO_MESSAGE_MAX_LENGTH = 5000

export type StudioMessageValidation =
  | { ok: true; message: string }
  | { ok: false; status: 400; error: string }

const INVALID = { ok: false, status: 400, error: 'Invalid request.' } as const

export function validateStudioMessage(body: unknown): StudioMessageValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return INVALID
  const { message } = body as Record<string, unknown>
  if (typeof message !== 'string') return INVALID
  const clean = sanitizeMultiline(message).trim()
  if (clean.length === 0 || clean.length > STUDIO_MESSAGE_MAX_LENGTH) return INVALID
  return { ok: true, message: clean }
}
