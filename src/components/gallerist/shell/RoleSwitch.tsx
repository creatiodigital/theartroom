'use client'

import Link from 'next/link'
import c from 'classnames'

import { blurOnPointerClick } from '@/components/admin/shell/blurOnPointerClick'

import { GALLERIST_HOME } from './galleristNav'

import styles from './RoleSwitch.module.scss'

type RoleSwitchProps = {
  /** The side the menu is on. */
  current: 'gallerist' | 'studio'
  /** The drawer closes itself on a choice. */
  onNavigate?: () => void
}

/**
 * "Gallerist | My artist studio" (gallerist-home.dc.html, `<nav aria-label="Switch account">`):
 * a gallerist who is also an artist keeps her own studio. Two links, the current one marked.
 */
export function RoleSwitch({ current, onNavigate }: RoleSwitchProps) {
  const option = (side: RoleSwitchProps['current'], href: string, label: string) => (
    <Link
      href={href}
      aria-current={current === side ? 'true' : undefined}
      className={c(styles.option, current === side && styles.current)}
      onClick={(event) => {
        blurOnPointerClick(event)
        onNavigate?.()
      }}
    >
      {label}
    </Link>
  )
  return (
    <nav aria-label="Switch account" className={styles.switch}>
      {option('gallerist', GALLERIST_HOME, 'Gallerist')}
      {option('studio', '/dashboard', 'My artist studio')}
    </nav>
  )
}
