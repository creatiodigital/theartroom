import { NextResponse, type NextRequest } from 'next/server'

import { csvField, csvTextField } from '@/lib/csv'
import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { refuseOutsiders } from '@/lib/newsletter/adminApi'
import {
  subscribersIn,
  subscribersOrder,
  type SubscriberTab,
} from '@/lib/newsletter/subscriberList'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const STATUS: Record<SubscriberTab, string> = {
  subscribed: 'Subscribed',
  pending: 'Waiting to confirm',
  unsubscribed: 'Unsubscribed',
}

/**
 * Admin › Subscribers › Export CSV (docs/newsletter N5): every address, its status and since when.
 * UTF-8 with a BOM so Excel keeps the accents, as the other exports.
 */
export async function GET(request: NextRequest) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal

  const lines: string[] = []
  for (const tab of ['subscribed', 'pending', 'unsubscribed'] as const) {
    const people = await prisma.newsletterSubscriber.findMany({
      where: subscribersIn(tab),
      orderBy: subscribersOrder(tab),
      select: { email: true, createdAt: true, confirmedAt: true, unsubscribedAt: true },
    })
    for (const person of people) {
      const since =
        (tab === 'subscribed'
          ? person.confirmedAt
          : tab === 'unsubscribed'
            ? person.unsubscribedAt
            : null) ?? person.createdAt
      lines.push(
        [
          csvTextField(person.email),
          csvField(STATUS[tab]),
          csvField(since.toISOString().slice(0, 10)),
        ].join(','),
      )
    }
  }
  // Everyone's addresses leave the site: the log says who took them.
  await recordAudit(await getActor(), {
    action: 'subscribers.export',
    details: { subscribers: lines.length },
  })

  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(`﻿${['Email,Status,Since', ...lines].join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="subscribers-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
