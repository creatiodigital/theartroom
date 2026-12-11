import type { Prisma } from '@/generated/prisma/client'

import { CONFIRM_DAYS } from './words'

/** Admin › Subscribers' three lists (docs/newsletter N5), shared by the page and its CSV. */

export const SUBSCRIBER_TABS = ['subscribed', 'pending', 'unsubscribed'] as const
export type SubscriberTab = (typeof SUBSCRIBER_TABS)[number]

export const isSubscriberTab = (value: unknown): value is SubscriberTab =>
  (SUBSCRIBER_TABS as readonly unknown[]).includes(value)

/** One list. A request nobody confirmed in time is already gone for everyone but the cleanup. */
export const subscribersIn = (tab: SubscriberTab): Prisma.NewsletterSubscriberWhereInput =>
  tab === 'pending'
    ? { status: tab, createdAt: { gte: new Date(Date.now() - CONFIRM_DAYS * 86_400_000) } }
    : { status: tab }

/** Newest first, by the date the list shows. */
export const subscribersOrder = (
  tab: SubscriberTab,
): Prisma.NewsletterSubscriberOrderByWithRelationInput[] => [
  tab === 'subscribed'
    ? { confirmedAt: 'desc' }
    : tab === 'pending'
      ? { createdAt: 'desc' }
      : { unsubscribedAt: 'desc' },
  { id: 'asc' },
]
