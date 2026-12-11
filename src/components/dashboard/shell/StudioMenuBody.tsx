'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { SignOut } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminNavItem, navItemClassName } from '@/components/admin/shell/AdminNavItem'
import { initialsOf } from '@/components/admin/ui/initials'
import { Button } from '@/components/ui/Button'
import { signOutAndVerify } from '@/lib/auth/signOutAndVerify'

import { RoleSwitch } from '@/components/gallerist/shell/RoleSwitch'
import { useEffectiveUser } from '@/hooks/useEffectiveUser'
import { sessionRole } from '@/lib/gallerists/permissions'

import { ImpersonationCard } from './ImpersonationCard'
import {
  CHANGE_PASSWORD_ITEM,
  GUIDE_ITEM,
  HOW_IT_WORKS_ITEM,
  STUDIO_NAV_ITEMS,
  STUDIO_SALES,
  isStudioItemActive,
} from './studioNav'
import { useStudioImpersonation, useStudioPerson } from './useStudioShell'

import styles from './StudioMenuBody.module.scss'

type StudioMenuBodyProps = {
  /** `sidebar` = the side menu; `drawer` = the phone drawer (48px rows). */
  layout: 'sidebar' | 'drawer'
  /** The drawer closes itself on any item. */
  onNavigate?: () => void
}

/**
 * Everything under the brand, shared by the side menu and the drawer: the
 * impersonation card, the five items, a divider, Guide and How selling works (owner
 * 2026-12-11: no longer in the foot), and the foot (who, the public page, Change password,
 * Log out). artist-home.dc.html; How selling works and Sales from
 * docs/artist-sales/designs/studio-home.dc.html.
 */
export function StudioMenuBody({ layout, onNavigate }: StudioMenuBodyProps) {
  const pathname = usePathname() ?? ''
  const impersonation = useStudioImpersonation()
  const person = useStudioPerson()
  const { realUser, isImpersonating } = useEffectiveUser()
  const size = layout === 'drawer' ? 'drawer' : 'menu'
  // docs/gallerists G1: a gallerist in her own studio gets the switch back to her gallerist
  // pages; viewing as one of her artists, no Sales (the API refuses it too). The same for an
  // admin viewing as a gallerist (the session is hers), under the impersonation card.
  const gallerist = sessionRole({ user: realUser }) === 'gallerist'
  const items = STUDIO_NAV_ITEMS.filter(
    (item) => !(gallerist && isImpersonating && item.href === STUDIO_SALES),
  )

  return (
    <>
      {impersonation && (
        <ImpersonationCard
          name={impersonation.name}
          line={impersonation.line}
          onStop={() => void impersonation.stop()}
          layout={layout}
        />
      )}
      {gallerist && !isImpersonating && <RoleSwitch current="studio" onNavigate={onNavigate} />}

      <div className={styles.group}>
        {items.map((item) => (
          <AdminNavItem
            key={item.href}
            item={item}
            tone="light"
            size={size}
            active={isStudioItemActive(pathname, item.href)}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      <div aria-hidden className={styles.divider} />

      <div className={styles.group}>
        {[GUIDE_ITEM, HOW_IT_WORKS_ITEM].map((item) => (
          <AdminNavItem
            key={item.href}
            item={item}
            tone="light"
            size={size}
            active={isStudioItemActive(pathname, item.href)}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      <div className={c(styles.foot, styles[layout])}>
        <div className={styles.person}>
          {person.imageUrl ? (
            <Image
              src={person.imageUrl}
              alt=""
              width={32}
              height={32}
              sizes="32px"
              unoptimized
              className={styles.avatar}
            />
          ) : (
            <span aria-hidden className={c(styles.avatar, styles.initials)}>
              {initialsOf(person.name)}
            </span>
          )}
          <span className={styles.who}>
            <span className={styles.name}>{person.name}</span>
            {person.publicHref && (
              <Link
                href={person.publicHref}
                target="_blank"
                rel="noopener noreferrer"
                prefetch={false}
                className={styles.publicLink}
              >
                View my public page<span aria-hidden> ↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>
            )}
          </span>
        </div>

        <AdminNavItem
          item={CHANGE_PASSWORD_ITEM}
          tone="light"
          size={size}
          active={isStudioItemActive(pathname, CHANGE_PASSWORD_ITEM.href)}
          onNavigate={onNavigate}
        />

        <Button
          variant="bare"
          font="dashboard"
          className={c(
            navItemClassName({ tone: 'light', size, compact: true, active: false }),
            styles.action,
          )}
          onClick={() => void signOutAndVerify()}
        >
          <SignOut size={size === 'drawer' ? 18 : 16} weight="light" aria-hidden />
          <span>Log out</span>
        </Button>
      </div>
    </>
  )
}
