'use client'

import { useId, useState } from 'react'

import { Toggle } from '@/components/ui/Toggle'

import { setGalleristCut } from './galleristsApi'
import styles from './Cuts.module.scss'

/**
 * A gallerist's cut, on or off (docs/gallerist-cut, owner 2026-12-07): on their row of the panel
 * and on their page. The admin's only, at any time: the gallerist never sees it.
 */
export function CutSwitch({
  gallerist,
  onDone,
  onError,
}: {
  gallerist: { id: string; name: string; firstName: string; cutEnabled: boolean }
  /** The page shows the message and reloads its data. */
  onDone: (message: string) => void
  onError: (message: string) => void
}) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const on = gallerist.cutEnabled

  const change = async (next: boolean) => {
    setBusy(true)
    const failed = await setGalleristCut(gallerist.id, next)
    setBusy(false)
    if (failed) {
      onError(failed)
      return
    }
    onDone(
      next
        ? `${gallerist.name}’s cut is on. ${gallerist.firstName} sees Sales, and prints paid from now on carry each artist’s cut.`
        : `${gallerist.name}’s cut is off. ${gallerist.firstName} sees nothing about sales, and prints paid from now on carry no cut.`,
    )
  }

  return (
    <span className={styles.cutSwitch}>
      <label htmlFor={id}>{on ? 'Cut on' : 'Cut off'}</label>
      <Toggle
        id={id}
        tone="admin"
        checked={on}
        disabled={busy}
        aria-label={`${gallerist.name} gets a cut of the gallery commission`}
        onChange={(event) => void change(event.target.checked)}
      />
    </span>
  )
}
