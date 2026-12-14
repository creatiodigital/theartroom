'use client'

import { useSyncExternalStore } from 'react'

import { createUnitStore } from './unitStore'

/**
 * The unit an artist types sizes in, in the artwork editor (owner, 2026-12-14: "for American
 * artists, cm will be difficult"). Apart from what the same browser chose as a visitor, and for
 * typing and reading only: what is saved, and sent to the lab, stays in cm.
 */
const { subscribe, getSnapshot, getServerSnapshot, setUnit } = createUnitStore('tar.units.studio')

export function useStudioUnits() {
  const unit = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  return { unit, setUnit }
}
