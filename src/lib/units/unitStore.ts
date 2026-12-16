import type { Unit } from './format'

/**
 * One saved choice of cm (default) or in, kept in this browser under its own key. Chosen only by
 * the person, never from IP, country, locale or browser language.
 *
 * The server and the first client render both see cm (`getServerSnapshot`), so hydration matches;
 * React then re-renders with the saved choice. Storage is read and written in try/catch: when it is
 * blocked (private windows, blocked site data) the choice still holds in memory for the visit, and
 * a fresh load starts at cm.
 */
export function createUnitStore(storageKey: string) {
  let current: Unit | null = null
  const listeners = new Set<() => void>()

  const readSaved = (): Unit => {
    try {
      return window.localStorage.getItem(storageKey) === 'in' ? 'in' : 'cm'
    } catch {
      return 'cm'
    }
  }

  return {
    getSnapshot: (): Unit => (current ??= readSaved()),
    getServerSnapshot: (): Unit => 'cm',
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setUnit(unit: Unit) {
      current = unit
      try {
        window.localStorage.setItem(storageKey, unit)
      } catch {
        // Storage blocked: the choice lives in memory until the page is left.
      }
      listeners.forEach((listener) => listener())
    },
  }
}
