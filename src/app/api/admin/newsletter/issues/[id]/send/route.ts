import { after, type NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import {
  adminAnswer,
  adminFailed,
  isUuid,
  readObject,
  refuseOutsiders,
} from '@/lib/newsletter/adminApi'
import { continueSend, issueProgress, retryFailed, startSend } from '@/lib/newsletter/sendIssue'
import prisma from '@/lib/prisma'

/** The send goes on after the answer, up to this long; the page starts the next run if need be. */
export const maxDuration = 300

const REFUSED = {
  'not-ready': 'Add a subject and some content first.',
  nobody: 'Nobody is subscribed yet.',
  changed: 'This newsletter changed or was already sent. Reload the page.',
} as const

/**
 * Admin › Newsletter (docs/newsletter N5): send to everyone (the admin typed SEND), carry on a
 * send that stopped, or try the failed ones again.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  if (!isUuid(id)) return adminAnswer({ error: 'Not found.' }, 404)
  const body = await readObject(request)

  try {
    if (body?.action === 'resume') {
      after(() => continueSend(id))
      return adminAnswer({ success: true })
    }
    if (body?.action === 'retry') {
      await retryFailed(id)
      after(() => continueSend(id))
      return adminAnswer({ success: true })
    }
    if (body?.confirm !== 'SEND') return adminAnswer({ error: 'Type SEND to send it.' }, 400)

    const result = await startSend(id)
    if (result !== 'started') return adminAnswer({ error: REFUSED[result] }, 409)

    const [issue, progress] = await Promise.all([
      prisma.newsletterIssue.findUnique({ where: { id }, select: { subject: true } }),
      issueProgress(id),
    ])
    await recordAudit(await getActor(), {
      action: 'newsletter.send',
      record: { type: 'newsletter', id, label: issue?.subject },
      details: { subscribers: progress?.waiting ?? 0 },
    })
    after(() => continueSend(id))
    return adminAnswer({ success: true })
  } catch (error) {
    return adminFailed('send', error, "Couldn't send. Please try again.")
  }
}
