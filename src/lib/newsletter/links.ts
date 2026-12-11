import { EMAIL_BRAND } from '@/lib/emails/brand'

import { confirmKey } from './confirmKey'

/**
 * The addresses in the newsletter's emails (docs/newsletter N2, N3). `issue` is the sent issue's
 * slug, so an unsubscribe knows which email it came from (N7).
 */
const link = (path: string, params: Record<string, string | undefined> = {}) => {
  const url = new URL(path, EMAIL_BRAND.siteUrl)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
  }
  return url.toString()
}

export const confirmLink = (token: string) =>
  link('/newsletter/confirm', { token, key: confirmKey(token) })

/** The page with its one button: the link people see. */
export const unsubscribeLink = (token: string, issue?: string) =>
  link('/newsletter/unsubscribe', { token, issue })

/** The mail apps' own Unsubscribe button posts here (RFC 8058). */
export const oneClickUnsubscribeLink = (token: string, issue?: string) =>
  link('/api/newsletter/unsubscribe', { token, issue })

export const issueLink = (slug: string) => link(`/newsletter/${slug}`)
