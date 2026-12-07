'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

import type { OrdersBadge } from './adminNav'

/**
 * The Exhibitions item's badge (docs/gallerists G2, exhibitions-admin.dc.html): exhibitions
 * marked ready to publish or re-publish (owner, 2026-12-04). Read on arriving at any admin page; hidden at 0 and when unknown.
 */
export function useReviewBadge(): OrdersBadge | null {
  const pathname = usePathname()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    fetch('/api/admin/exhibitions/review-count')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { count?: unknown } | null) => {
        if (live) setCount(typeof data?.count === 'number' ? data.count : null)
      })
      .catch(() => {
        if (live) setCount(null)
      })
    return () => {
      live = false
    }
  }, [pathname])

  if (!count) return null
  return {
    count,
    tone: 'amber',
    label: count === 1 ? '1 exhibition to publish' : `${count} exhibitions to publish`,
  }
}
