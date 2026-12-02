import { Cube, LockSimple } from '@phosphor-icons/react'
import c from 'classnames'

import styles from './ObjectSpaceChip.module.scss'

const CHIP: Record<string, { label: string; short: string; className: string } | undefined> = {
  ready: { label: 'In the 3D space', short: 'Ready', className: styles.ready },
  // docs/gallerists G4: a raw scan the admin hasn't optimized yet; nothing in the room.
  raw: { label: 'Needs optimization', short: 'Needs optimization', className: styles.raw },
}

/**
 * An Object's 3D state (docs/objects, objects-library / objects-editor): "In the 3D space" once
 * its model is ready; "Needs optimization" while only a raw scan is in (docs/gallerists G4);
 * nothing otherwise. `short`: the editor's In the 3D space panel, after a dot.
 */
export function ObjectSpaceChip({
  modelStatus,
  hasRawScan = false,
  short = false,
}: {
  modelStatus?: string | null
  /** A raw scan is stored (shown only while no model is in the room). */
  hasRawScan?: boolean
  short?: boolean
}) {
  const chip = CHIP[modelStatus === 'ready' ? 'ready' : hasRawScan ? 'raw' : '']
  if (!chip) return null
  const Icon = chip === CHIP.raw ? LockSimple : Cube
  return (
    <span className={c(styles.chip, chip.className)}>
      {short ? (
        <span aria-hidden className={styles.dot} />
      ) : (
        <Icon size={12} weight="regular" aria-hidden />
      )}
      {short ? chip.short : chip.label}
    </span>
  )
}
