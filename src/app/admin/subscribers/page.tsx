import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { auth } from '@/auth'
import { Subscribers, type SubscriberRow } from '@/components/admin/newsletter/Subscribers'
import { isAdminOrAbove } from '@/lib/authUtils'
import { newsletterDay } from '@/lib/newsletter/dates'
import { isSubscriberTab, subscribersIn, subscribersOrder } from '@/lib/newsletter/subscriberList'
import { NEWSLETTER_SOURCES } from '@/lib/newsletter/words'
import prisma from '@/lib/prisma'

export const metadata: Metadata = {
  title: { absolute: 'Subscribers — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 50

type SubscribersPageProps = {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>
}

/**
 * Admin · Gallery › Subscribers (docs/newsletter N5): the newsletter's list, read here on the
 * server, 50 a page. The proxy lets only admins into /admin, and this page checks again before
 * reading anything.
 */
export default async function SubscribersPage({ searchParams }: SubscribersPageProps) {
  const session = await auth()
  if (!isAdminOrAbove(session?.user?.userType)) notFound()

  const params = await searchParams
  const tab = isSubscriberTab(params.status) ? params.status : 'subscribed'
  const search = (params.q ?? '').trim().toLowerCase().slice(0, 100)
  const where = {
    ...subscribersIn(tab),
    ...(search ? { email: { contains: search } } : {}),
  }

  const [subscribed, pending, unsubscribed, total] = await Promise.all([
    prisma.newsletterSubscriber.count({ where: subscribersIn('subscribed') }),
    prisma.newsletterSubscriber.count({ where: subscribersIn('pending') }),
    prisma.newsletterSubscriber.count({ where: subscribersIn('unsubscribed') }),
    prisma.newsletterSubscriber.count({ where }),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1))

  const people = await prisma.newsletterSubscriber.findMany({
    where,
    orderBy: subscribersOrder(tab),
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      email: true,
      source: true,
      createdAt: true,
      confirmedAt: true,
      unsubscribedAt: true,
      unsubscribeMethod: true,
      lastSentAt: true,
      unsubscribedFromIssue: { select: { subject: true } },
    },
  })

  const sources: Record<string, string> = NEWSLETTER_SOURCES
  const rows: SubscriberRow[] = people.map((person) => ({
    id: person.id,
    email: person.email,
    since: newsletterDay(
      (tab === 'subscribed'
        ? person.confirmedAt
        : tab === 'unsubscribed'
          ? person.unsubscribedAt
          : null) ?? person.createdAt,
    ),
    source: sources[person.source] ?? person.source,
    lastSent: person.lastSentAt ? newsletterDay(person.lastSentAt) : null,
    from: person.unsubscribedFromIssue?.subject ?? null,
    how:
      person.unsubscribeMethod === 'one_click'
        ? 'Mail app button'
        : person.unsubscribeMethod === 'page'
          ? 'Our page'
          : null,
  }))

  return (
    <Subscribers
      rows={rows}
      counts={{ subscribed, pending, unsubscribed }}
      tab={tab}
      search={search}
      total={total}
      page={page}
      pages={pages}
    />
  )
}
