import { after, type NextRequest, type NextResponse } from 'next/server'

import { accepted, failed, fieldOf, readOwnJson, refused, tooMany } from '@/lib/newsletter/api'
import { mayAskToSubscribe } from '@/lib/newsletter/limits'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import {
  linkHolder,
  reportNewsletterError,
  requestConfirmation,
} from '@/lib/newsletter/subscribers'

/** "Subscribe again" on the goodbye page (docs/newsletter N2): a new confirmation email. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const message = await readOwnJson(request)
    if (message.refusal) return message.refusal
    if (!(await mayAskToSubscribe(request))) return tooMany()
    const token = fieldOf(message.body, 'token')
    if (!isLinkToken(token)) return refused(400)

    const holder = await linkHolder(token)
    if (!holder) return refused(410)
    after(() => requestConfirmation(holder.email, 'footer'))
    return accepted()
  } catch (error) {
    reportNewsletterError('resubscribe', error)
    return failed()
  }
}
