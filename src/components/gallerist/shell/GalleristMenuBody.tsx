'use client'

import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { SignOut } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminNavItem, navItemClassName } from '@/components/admin/shell/AdminNavItem'
import { initialsOf } from '@/components/admin/ui/initials'
import { ImpersonationCard } from '@/components/dashboard/shell/ImpersonationCard'
import { ADMIN_AS_GALLERIST_LINE } from '@/components/dashboard/shell/useStudioShell'
import { Button } from '@/components/ui/Button'
import { useEffectiveUser } from '@/hooks/useEffectiveUser'
import { signOutAndVerify } from '@/lib/auth/signOutAndVerify'

import {
  GALLERIST_NAV_ITEMS,
  GALLERIST_SALES,
  GUIDE_ITEM,
  PERMISSIONS_ITEM,
  isGalleristItemActive,
} from './galleristNav'
import { useGalleristShell } from './GalleristShellContext'
import { RoleSwitch } from './RoleSwitch'

import studioStyles from '@/components/dashboard/shell/StudioMenuBody.module.scss'
import styles from './GalleristMenuBody.module.scss'

type GalleristMenuBodyProps = {
  /** `sidebar` = the side menu; `drawer` = the phone drawer (48px rows). */
  layout: 'sidebar' | 'drawer'
  onNavigate?: () => void
}

/**
 * Everything under the brand (gallerist-home.dc.html): for an admin viewing as her, the
 * impersonation card; the role switch; Home / Artists / Exhibitions, and the foot: Guide, What gallerists
 * can do, who, Log out. The studio's menu pieces and styles, so the two read as one.
 */
export function GalleristMenuBody({ layout, onNavigate }: GalleristMenuBodyProps) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const { gallerist, adminView } = useGalleristShell()
  const { stopImpersonation } = useEffectiveUser()
  const size = layout === 'drawer' ? 'drawer' : 'menu'
  const fullName = `${gallerist.name} ${gallerist.lastName}`.trim()

  return (
    <>
      {adminView && (
        <ImpersonationCard
          name={fullName}
          line={ADMIN_AS_GALLERIST_LINE}
          onStop={() => void stopImpersonation().then(() => router.push('/admin/dashboard'))}
          layout={layout}
        />
      )}
      {gallerist.isArtist && <RoleSwitch current="gallerist" onNavigate={onNavigate} />}

      <div className={studioStyles.group}>
        {GALLERIST_NAV_ITEMS.filter(
          (item) => gallerist.seesSales || item.href !== GALLERIST_SALES,
        ).map((item) => (
          <AdminNavItem
            key={item.href}
            item={item}
            tone="light"
            size={size}
            active={isGalleristItemActive(pathname, item.href)}
            onNavigate={onNavigate}
          />
        ))}
      </div>

      <div aria-hidden className={studioStyles.divider} />

      <div className={studioStyles.group}>
        <AdminNavItem
          item={GUIDE_ITEM}
          tone="light"
          size={size}
          active={isGalleristItemActive(pathname, GUIDE_ITEM.href)}
          onNavigate={onNavigate}
        />
      </div>

      <div className={c(studioStyles.foot, studioStyles[layout])}>
        <AdminNavItem
          item={PERMISSIONS_ITEM}
          tone="light"
          size={size}
          active={isGalleristItemActive(pathname, PERMISSIONS_ITEM.href)}
          onNavigate={onNavigate}
        />

        <div className={studioStyles.person}>
          {gallerist.profileImageUrl ? (
            <Image
              src={gallerist.profileImageUrl}
              alt=""
              width={32}
              height={32}
              sizes="32px"
              unoptimized
              className={studioStyles.avatar}
            />
          ) : (
            <span aria-hidden className={c(studioStyles.avatar, studioStyles.initials)}>
              {initialsOf(fullName)}
            </span>
          )}
          <span className={studioStyles.who}>
            <span className={studioStyles.name}>{fullName}</span>
            <span className={styles.role}>Gallerist</span>
          </span>
        </div>

        <Button
          variant="bare"
          font="dashboard"
          className={c(
            navItemClassName({ tone: 'light', size, compact: true, active: false }),
            studioStyles.action,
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
