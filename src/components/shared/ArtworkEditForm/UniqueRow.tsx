import type { ReactNode } from 'react'
import c from 'classnames'

import type { UniqueStepId } from '@/lib/uniqueSales/piece'

import styles from './UniquePieceSection.module.scss'

/** Where the checklist's line takes you. */
export const uniqueStepAnchor = (step: UniqueStepId) => `unique-step-${step}`

/** One part of the section: its title on the left, its fields on the right, stacked when narrow. */
export function UniqueRow({
  title,
  tag,
  step,
  className,
  children,
}: {
  title: ReactNode
  tag?: ReactNode
  step?: UniqueStepId
  className?: string
  children: ReactNode
}) {
  return (
    <div id={step && uniqueStepAnchor(step)} className={c(styles.row, className)}>
      <div className={styles.rowHead}>
        <h3 className={styles.rowTitle}>{title}</h3>
        {tag}
      </div>
      <div className={styles.rowBody}>{children}</div>
    </div>
  )
}
