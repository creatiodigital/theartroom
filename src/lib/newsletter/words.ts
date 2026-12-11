/**
 * The newsletter form's words (docs/newsletter N2), in one place because they are also what a
 * person agrees to: each subscriber's row keeps them (`consentText`). Change any of them and raise
 * the version, so every row still says exactly what its form said.
 */
export const NEWSLETTER_FORM = {
  label: 'Newsletter',
  title: 'New exhibitions and artists, in your inbox.',
  line: 'Only that, and the occasional special announcement. No marketing, ever.',
  button: 'Subscribe',
  note: 'We’ll email you a link to confirm. Unsubscribe in one click, any time.',
} as const

const CONSENT_VERSION = 'footer-1'

export const NEWSLETTER_CONSENT_TEXT = `[${CONSENT_VERSION}] ${NEWSLETTER_FORM.title} ${NEWSLETTER_FORM.line} ${NEWSLETTER_FORM.note}`

/** The confirmation link works this long; after it, an address that never confirmed is deleted. */
export const CONFIRM_DAYS = 7

/** An unsubscribed address is kept this long, then deleted. */
export const UNSUBSCRIBED_DAYS = 30

/** Where somebody subscribed: the fixed values the site sends. */
export const NEWSLETTER_SOURCES = { footer: 'Footer' } as const
export type NewsletterSource = keyof typeof NEWSLETTER_SOURCES
