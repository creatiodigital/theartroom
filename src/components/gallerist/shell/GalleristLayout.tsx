'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

import { AdminDialogProvider } from '@/components/admin/shell/AdminDialogContext'
import { ShellFrame } from '@/components/admin/shell/ShellFrame'
import { usePresence } from '@/components/gallerist/locks/usePresence'
import { GUIDE_ARTICLE } from '@/components/dashboard/shell/studioNav'
import { useEffectiveUser } from '@/hooks/useEffectiveUser'

import { GalleristMenuDrawer } from './GalleristMenuDrawer'
import { GalleristShellProvider, type GalleristShellValue } from './GalleristShellContext'
import { GalleristSidebar } from './GalleristSidebar'
import { GalleristTopBar } from './GalleristTopBar'

/**
 * The frame of every /gallerist page (docs/gallerists G1): the studio's light ShellFrame with the
 * gallerist menu. Mounted once by src/app/gallerist/layout.tsx, which decides whose pages these
 * are (getGalleristView) and passes it in.
 *
 * Her gallerist pages are always her own self: landing here while she still views as one of her
 * artists ends that, as an admin page does for an admin (AdminLayout), and only in a tab she is
 * looking at. An admin viewing as a gallerist is her here (the session is hers): the same, and
 * they stay her.
 */
export function GalleristLayout({
  value,
  children,
}: {
  value: GalleristShellValue
  children: ReactNode
}) {
  const pathname = usePathname() ?? ''
  const { isImpersonating, stopImpersonation } = useEffectiveUser()
  // docs/gallerists G3: Active now.
  usePresence()

  const ending = useRef(false)
  useEffect(() => {
    if (!isImpersonating) return
    const endIfSeen = () => {
      if (document.visibilityState !== 'visible' || ending.current) return
      ending.current = true
      void stopImpersonation({ onlyArtist: true }).finally(() => {
        ending.current = false
      })
    }
    endIfSeen()
    document.addEventListener('visibilitychange', endIfSeen)
    return () => document.removeEventListener('visibilitychange', endIfSeen)
  }, [isImpersonating, stopImpersonation])

  return (
    <GalleristShellProvider value={value}>
      <ShellFrame
        variant="studio"
        wrap={(frame) => <AdminDialogProvider>{frame}</AdminDialogProvider>}
        sidebar={<GalleristSidebar />}
        topBar={(menu) => <GalleristTopBar {...menu} />}
        drawer={(onClose) => <GalleristMenuDrawer onClose={onClose} />}
        topLine={value.adminView}
        // A guide article reads in the 880px column, as in the studio.
        width={GUIDE_ARTICLE.test(pathname) ? 'form' : 'list'}
      >
        {children}
      </ShellFrame>
    </GalleristShellProvider>
  )
}
