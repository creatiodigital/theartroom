'use client'

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'

import type { Unit } from './format'
import { createUnitStore } from './unitStore'

/**
 * The visitor's unit for sizes, cm (default) or in (docs/public-redesign/units.md). The size text
 * keeps its place when it changes: only the numbers do. The artwork editor has its own choice
 * (useStudioUnits).
 */
export const UNITS_STORAGE_KEY = 'tar.units'

const { subscribe, getSnapshot, getServerSnapshot, setUnit } = createUnitStore(UNITS_STORAGE_KEY)

type UnitsContextValue = { unit: Unit; setUnit: (unit: Unit) => void }

const UnitsContext = createContext<UnitsContextValue>({ unit: 'cm', setUnit: () => {} })

export function UnitsProvider({ children }: { children: ReactNode }) {
  const unit = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const value = useMemo(() => ({ unit, setUnit }), [unit])
  return <UnitsContext.Provider value={value}>{children}</UnitsContext.Provider>
}

/** `{ unit, setUnit }`. Outside a provider: cm, and choosing does nothing. */
export function useUnits(): UnitsContextValue {
  return useContext(UnitsContext)
}
