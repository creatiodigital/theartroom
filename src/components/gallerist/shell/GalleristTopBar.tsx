'use client'

import type { ShellMenuControls } from '@/components/admin/shell/ShellFrame'
import { ShellTopBar } from '@/components/admin/shell/ShellTopBar'
import { ShellWordmark } from '@/components/admin/shell/ShellWordmark'

import { GALLERIST_HOME } from './galleristNav'

/** The gallerist's light top bar under 900px (gallerist-home-phone.dc.html). */
export function GalleristTopBar({ menuOpen, onOpenMenu, menuButtonRef }: ShellMenuControls) {
  return (
    <ShellTopBar
      tone="light"
      wordmark={
        <ShellWordmark
          href={GALLERIST_HOME}
          tag="Gallerist"
          tone="light"
          size="bar"
          layout="stacked"
        />
      }
      menuLabel="Open menu"
      menuOpen={menuOpen}
      onOpenMenu={onOpenMenu}
      menuButtonRef={menuButtonRef}
    />
  )
}
