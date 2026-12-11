import { after, type NextRequest, type NextResponse } from 'next/server'

import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { accepted, failed, readOwnJson, refused, tooMany } from '@/lib/newsletter/api'
import { mayAskToSubscribe } from '@/lib/newsletter/limits'
import { reportNewsletterError, requestConfirmation } from '@/lib/newsletter/subscribers'
import { validateSubscribe } from '@/lib/newsletter/validateSubscribe'

/**
 * The footer's newsletter form (docs/newsletter N2, N4): sends the confirmation email. Built like
 * /api/feedback, with its silent bot checks (the same signed token, from GET /api/feedback). One
 * answer for everyone, so it never tells who is on the list.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const message = await readOwnJson(request)
    if (message.refusal) return message.refusal
    if (!(await mayAskToSubscribe(request))) return tooMany()

    const result = validateSubscribe(message.body, { now: Date.now(), secret: feedbackSecret() })
    if (!result.ok) return result.drop ? accepted() : refused(400)

    after(() => requestConfirmation(result.email, 'footer'))
    return accepted()
  } catch (error) {
    reportNewsletterError('subscribe', error)
    return failed()
  }
}
