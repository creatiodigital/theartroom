'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

import { useAttentionCounts } from './AdminShellContext'
import { ordersBadge, type NavBadge, type OrdersBadge } from './adminNav'

const RECOUNT = 'admin:recount'

/** For a page whose decision changes a count while it stays open. */
export const recountNavBadges = () => window.dispatchEvent(new Event(RECOUNT))

/**
 * A count of its own, read on arriving at any admin page and on `recountNavBadges`; null while
 * unknown or after a failure.
 */
function useCount(url: string): number | null {
  const pathname = usePathname()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    const read = () =>
      void fetch(url)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { count?: unknown } | null) => {
          if (live) setCount(typeof data?.count === 'number' ? data.count : null)
        })
        .catch(() => {
          if (live) setCount(null)
        })
    read()
    window.addEventListener(RECOUNT, read)
    return () => {
      live = false
      window.removeEventListener(RECOUNT, read)
    }
  }, [url, pathname])

  return count
}

const badgeOf = (
  count: number | null,
  tone: OrdersBadge['tone'],
  one: string,
  many: string,
): OrdersBadge | null =>
  count ? { count, tone, label: `${count} ${count === 1 ? one : many}` } : null

/**
 * The menu's badges, for the side menu and the phone's: Orders; Exhibitions marked ready to publish
 * or re-publish (docs/gallerists G2); Unique pieces waiting for approval (docs/unique-sales UQ5,
 * red on its board) and Inquiries to answer (UQ10). Hidden at 0 and when unknown.
 */
export function useNavBadges(): Record<NavBadge, OrdersBadge | null> {
  const { metrics } = useAttentionCounts()
  const exhibitions = useCount('/api/admin/exhibitions/review-count')
  const originals = useCount('/api/admin/unique-pieces/count')
  const inquiries = useCount('/api/admin/inquiries/count')
  return {
    orders: ordersBadge(metrics),
    exhibitions: badgeOf(exhibitions, 'amber', 'exhibition to publish', 'exhibitions to publish'),
    originals: badgeOf(originals, 'red', 'piece to approve', 'pieces to approve'),
    inquiries: badgeOf(inquiries, 'red', 'inquiry to answer', 'inquiries to answer'),
  }
}
