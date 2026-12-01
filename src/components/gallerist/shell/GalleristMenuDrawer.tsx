'use client'

import { ShellDrawer } from '@/components/admin/shell/ShellDrawer'
import { ShellWordmark } from '@/components/admin/shell/ShellWordmark'

import { GalleristMenuBody } from './GalleristMenuBody'

import studioStyles from '@/components/dashboard/shell/StudioMenuBody.module.scss'

/** The gallerist's phone menu: full screen, white, as the studio's. */
export function GalleristMenuDrawer({ onClose }: { onClose: () => void }) {
  return (
    <ShellDrawer
      tone="light"
      label="Gallerist menu"
      wordmark={<ShellWordmark tag="Gallerist" tone="light" size="bar" layout="stacked" />}
      onClose={onClose}
    >
      <nav aria-label="Gallerist" className={studioStyles.drawerNav}>
        <GalleristMenuBody layout="drawer" onNavigate={onClose} />
      </nav>
    </ShellDrawer>
  )
}
