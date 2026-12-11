import { NextResponse, type NextRequest } from 'next/server'

import {
  accepted,
  failed,
  fieldOf,
  issueSlugOf,
  readOwnJson,
  refused,
} from '@/lib/newsletter/api'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import { reportNewsletterError, unsubscribe } from '@/lib/newsletter/subscribers'

/**
 * Unsubscribe (docs/newsletter N3), two ways in, both instant, with no login and no limit:
 *
 * - the mail apps' own button posts here with the token in the link (RFC 8058, `one_click`);
 * - our page's button posts JSON from this site (`page`).
 *
 * A GET never unsubscribes: some mail scanners open every link. It goes to the page with the button.
 */
export function GET(request: NextRequest) {
  const { search } = request.nextUrl
  // Relative, so it stays on the address the visitor is on.
  return new NextResponse(null, {
    status: 303,
    headers: { Location: `/newsletter/unsubscribe${search}`, 'Cache-Control': 'no-store' },
  })
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const params = request.nextUrl.searchParams
    const linked = params.get('token')
    if (linked !== null) {
      // The same answer for an unknown link: mail apps only need to know it arrived.
      if (isLinkToken(linked)) await unsubscribe(linked, 'one_click', issueSlugOf(params.get('issue')))
      return accepted()
    }

    const message = await readOwnJson(request)
    if (message.refusal) return message.refusal
    const token = fieldOf(message.body, 'token')
    if (!isLinkToken(token)) return refused(400)
    const known = await unsubscribe(token, 'page', issueSlugOf(fieldOf(message.body, 'issue')))
    return known ? accepted() : refused(410)
  } catch (error) {
    reportNewsletterError('unsubscribe', error)
    return failed()
  }
}
