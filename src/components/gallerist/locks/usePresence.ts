'use client'

import { useEffect } from 'react'

import { PRESENCE_HEARTBEAT_SECONDS } from '@/lib/gallerists/locks'

/**
 * "Active now" (docs/gallerists G3): a signed-in page says it's open, on mount and every
 * PRESENCE_HEARTBEAT_SECONDS while the tab is visible. The studio, gallerist and admin shells.
 */
export function usePresence(enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const beat = () => {
      if (document.visibilityState !== 'visible') return
      void fetch('/api/presence', { method: 'POST' }).catch(() => {})
    }
    beat()
    const timer = window.setInterval(beat, PRESENCE_HEARTBEAT_SECONDS * 1000)
    document.addEventListener('visibilitychange', beat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [enabled])
}
