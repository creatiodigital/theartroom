'use client'

import { createContext, useContext, type ReactNode } from 'react'

/** Whose gallerist pages these are, from the server (getGalleristView). */
export type GalleristShellValue = {
  gallerist: {
    id: string
    name: string
    lastName: string
    profileImageUrl: string | null
    /** She has her own artist account (the "You" card, the role switch). */
    isArtist: boolean
    /** Their cut is on (docs/gallerist-cut, the cut switch): the menu has Sales. */
    seesSales: boolean
  }
  /** An admin is viewing as this gallerist (docs/gallerists G1). */
  adminView: boolean
}

const GalleristShellContext = createContext<GalleristShellValue | null>(null)

export function GalleristShellProvider({
  value,
  children,
}: {
  value: GalleristShellValue
  children: ReactNode
}) {
  return <GalleristShellContext.Provider value={value}>{children}</GalleristShellContext.Provider>
}

export function useGalleristShell(): GalleristShellValue {
  const value = useContext(GalleristShellContext)
  if (!value) throw new Error('useGalleristShell outside GalleristShellProvider')
  return value
}
