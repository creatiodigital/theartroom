'use client'

import { useEffect, useRef, type ReactNode } from 'react'

import { AdminDialogProvider } from '@/components/admin/shell/AdminDialogContext'
import { ShellFrame } from '@/components/admin/shell/ShellFrame'
import { usePresence } from '@/components/gallerist/locks/usePresence'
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
 * looking at. An admin viewing as a gallerist stays so: that is what these pages show him.
 */
export function GalleristLayout({
  value,
  children,
}: {
  value: GalleristShellValue
  children: ReactNode
}) {
  const { isImpersonating, stopImpersonation } = useEffectiveUser()
  const endOwnImpersonation = isImpersonating && !value.adminView
  // docs/gallerists G3: Active now.
  usePresence()

  const ending = useRef(false)
  useEffect(() => {
    if (!endOwnImpersonation) return
    const endIfSeen = () => {
      if (document.visibilityState !== 'visible' || ending.current) return
      ending.current = true
      void stopImpersonation().finally(() => {
        ending.current = false
      })
    }
    endIfSeen()
    document.addEventListener('visibilitychange', endIfSeen)
    return () => document.removeEventListener('visibilitychange', endIfSeen)
  }, [endOwnImpersonation, stopImpersonation])

  return (
    <GalleristShellProvider value={value}>
      <ShellFrame
        variant="studio"
        wrap={(frame) => <AdminDialogProvider>{frame}</AdminDialogProvider>}
        sidebar={<GalleristSidebar />}
        topBar={(menu) => <GalleristTopBar {...menu} />}
        drawer={(onClose) => <GalleristMenuDrawer onClose={onClose} />}
        topLine={value.adminView}
        width="list"
      >
        {children}
      </ShellFrame>
    </GalleristShellProvider>
  )
}
