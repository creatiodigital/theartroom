'use client'

import { useEffect, useState } from 'react'

import {
  PRESENCE_HEARTBEAT_SECONDS,
  type LockHolder,
  type LockRecordType,
} from '@/lib/gallerists/locks'

/**
 * The "Maria is editing" badges of a list (GET /api/locks): who else holds a live lock on these
 * records, by id. Refreshed every PRESENCE_HEARTBEAT_SECONDS while the list is open.
 */
export function useEditingBadges(type: LockRecordType, ids: string[]): Record<string, LockHolder> {
  const [badges, setBadges] = useState<Record<string, LockHolder>>({})
  const key = [...ids].sort().join(',')

  useEffect(() => {
    if (!key) {
      setBadges({})
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch(`/api/locks?type=${type}&ids=${encodeURIComponent(key)}`)
        if (!response.ok) return
        const data = (await response.json()) as { badges: Record<string, LockHolder> }
        if (!cancelled) setBadges(data.badges ?? {})
      } catch {
        // Badges are a hint; a missed refresh waits for the next.
      }
    }
    void load()
    const timer = window.setInterval(load, PRESENCE_HEARTBEAT_SECONDS * 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [type, key])

  return badges
}
