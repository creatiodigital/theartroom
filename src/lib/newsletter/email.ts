import { isEmail, MAX_LENGTHS } from '@/lib/validation'
import { sanitizeLine } from '@/utils/sanitizeLine'

/** The address's own rules, shared by the form and the server: the site's (lib/validation). */

export const EMAIL_MAX_LENGTH = MAX_LENGTHS.email
export const isSubscribableEmail = isEmail

/** One spelling per address, so the list never holds the same one twice. */
export const normalizeEmail = (value: string) => sanitizeLine(value).toLowerCase()
