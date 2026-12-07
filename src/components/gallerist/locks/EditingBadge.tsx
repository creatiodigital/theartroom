'use client'

import { PencilSimpleLine } from '@phosphor-icons/react'

import { StatusPill } from '@/components/admin/ui/StatusPill'
import { clockTime, type LockHolder } from '@/lib/gallerists/locks'

import styles from './locks.module.scss'

/**
 * "Maria is editing" in lists and cards (lock-states.dc.html §1). Shown to everyone but the person
 * editing; the tooltip and the accessible name add "since 10:52".
 */
export function EditingBadge({ holder }: { holder: LockHolder | undefined }) {
  if (!holder) return null
  const since = `since ${clockTime(holder.since)}`
  return (
    <span className={styles.badge} title={`${holder.name} is editing, ${since}`}>
      <StatusPill label={`${holder.firstName} is editing`} tone="amber" icon={PencilSimpleLine} />
      <span className="sr-only">, {since}</span>
    </span>
  )
}
