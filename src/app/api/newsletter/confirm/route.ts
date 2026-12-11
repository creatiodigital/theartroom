import { after, type NextRequest, type NextResponse } from 'next/server'

import { accepted, failed, fieldOf, readOwnJson, refused } from '@/lib/newsletter/api'
import { isConfirmKey } from '@/lib/newsletter/confirmKey'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import { confirmSubscription, reportNewsletterError, welcome } from '@/lib/newsletter/subscribers'

/**
 * The confirmation page calls this once it is open in a browser (docs/newsletter N2): opening the
 * link alone changes nothing, because mail scanners open links too.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const message = await readOwnJson(request)
    if (message.refusal) return message.refusal
    const token = fieldOf(message.body, 'token')
    if (!isLinkToken(token)) return refused(400)
    if (!isConfirmKey(token, fieldOf(message.body, 'key'))) return refused(410)

    const result = await confirmSubscription(token)
    if (!result.ok) return refused(410)
    const { joined } = result
    if (joined) after(() => welcome(joined, token))
    return accepted()
  } catch (error) {
    reportNewsletterError('confirm', error)
    return failed()
  }
}
