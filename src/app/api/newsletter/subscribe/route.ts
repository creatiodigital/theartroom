import { after, type NextRequest, type NextResponse } from 'next/server'

import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { accepted, answer, failed, readOwnJson, refused, tooMany } from '@/lib/newsletter/api'
import { issueFormToken } from '@/lib/newsletter/formToken'
import { mayAskToSubscribe, spendFormToken } from '@/lib/newsletter/limits'
import {
  isSubscribed,
  reportNewsletterError,
  requestConfirmation,
} from '@/lib/newsletter/subscribers'
import { validateSubscribe } from '@/lib/newsletter/validateSubscribe'

/** The form's signed token, asked for when someone opens it (docs/newsletter N4; no cookies). */
export async function GET(): Promise<NextResponse> {
  const secret = feedbackSecret()
  if (!secret) {
    console.error('Newsletter: no server secret, so no token can be issued.')
    return failed()
  }
  return answer({ token: issueFormToken(Date.now(), secret) })
}

/**
 * The footer's newsletter form (docs/newsletter N2, N4): sends the confirmation email. The silent
 * bot checks come first, so a flood of robots never reaches the database. An address already on the
 * list is told so (owner, 2026-12-11), past those checks and the limits; a robot never is.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const message = await readOwnJson(request)
    if (message.refusal) return message.refusal

    const result = validateSubscribe(message.body, { now: Date.now(), secret: feedbackSecret() })
    if (!result.ok) return result.drop ? accepted() : refused(400)

    if (!(await mayAskToSubscribe(request))) return tooMany()
    // Sent before with this same opening: a robot repeating itself.
    if (!(await spendFormToken(result.nonce))) return accepted()

    if (await isSubscribed(result.email)) return answer({ success: true, subscribed: true })
    after(() => requestConfirmation(result.email, 'footer'))
    return accepted()
  } catch (error) {
    reportNewsletterError('subscribe', error)
    return failed()
  }
}
