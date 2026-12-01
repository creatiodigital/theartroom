'use client'

import { ShellSidebar } from '@/components/admin/shell/ShellSidebar'
import { ShellWordmark } from '@/components/admin/shell/ShellWordmark'

import { GalleristMenuBody } from './GalleristMenuBody'
import { GALLERIST_HOME } from './galleristNav'

/** The gallerist's white side menu, 900px and up. gallerist-home.dc.html, `<nav aria-label="Gallerist">`. */
export function GalleristSidebar() {
  return (
    <ShellSidebar tone="light" label="Gallerist">
      <ShellWordmark
        href={GALLERIST_HOME}
        tag="Gallerist"
        tone="light"
        size="menu"
        layout="stacked"
      />
      <GalleristMenuBody layout="sidebar" />
    </ShellSidebar>
  )
}
