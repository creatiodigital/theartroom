import type { NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { adminAnswer, adminFailed, isUuid, refuseOutsiders } from '@/lib/newsletter/adminApi'
import { newLinkToken } from '@/lib/newsletter/linkToken'
import { sendTest } from '@/lib/newsletter/sendIssue'
import prisma from '@/lib/prisma'
import { rateLimit } from '@/lib/rateLimit'

/** "Send a test to me" (docs/newsletter N5): to the signed-in admin's own address, only. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  const actor = await getActor()
  if (!isUuid(id) || !actor) return adminAnswer({ error: 'Not found.' }, 404)

  try {
    const me = await prisma.user.findUnique({
      where: { id: actor.person.id },
      select: { email: true },
    })
    if (!me?.email) return adminAnswer({ error: 'Your account has no email address.' }, 400)
    const { success } = await rateLimit({
      name: 'newsletter-test',
      key: actor.person.id,
      limit: 10,
      windowSeconds: 600,
    })
    if (!success) return adminAnswer({ error: 'Too many tests. Please wait a few minutes.' }, 429)
    const sent = await sendTest(id, me.email, newLinkToken())
    return sent ? adminAnswer({ to: me.email }) : adminAnswer({ error: 'Not found.' }, 404)
  } catch (error) {
    return adminFailed('test', error, "Couldn't send the test. Please try again.")
  }
}
