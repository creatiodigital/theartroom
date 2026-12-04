import { Door, House, Question, Users } from '@phosphor-icons/react'

import { isNavItemActive, type AdminNavItemDef } from '@/components/admin/shell/adminNav'

export const GALLERIST_HOME = '/gallerist'
export const GALLERIST_ARTISTS = '/gallerist/artists'
export const GALLERIST_EXHIBITIONS = '/gallerist/exhibitions'
export const GALLERIST_PERMISSIONS = '/gallerist/permissions'

/** The gallerist menu (gallerist-home.dc.html), in order. */
export const GALLERIST_NAV_ITEMS: AdminNavItemDef[] = [
  { label: 'Home', href: GALLERIST_HOME, icon: House },
  { label: 'Artists', href: GALLERIST_ARTISTS, icon: Users },
  { label: 'Exhibitions', href: GALLERIST_EXHIBITIONS, icon: Door },
]

/** The foot's first row (permissions.dc.html). */
export const PERMISSIONS_ITEM: AdminNavItemDef = {
  label: 'What gallerists can do',
  href: GALLERIST_PERMISSIONS,
  icon: Question,
  compact: true,
}

/** Home lights on its own page only; the rest for their page and what is under it. */
export function isGalleristItemActive(pathname: string, href: string): boolean {
  if (href === GALLERIST_HOME) return pathname === GALLERIST_HOME
  return isNavItemActive(pathname, href)
}
