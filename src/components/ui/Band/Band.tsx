import type { ReactNode } from 'react'
import c from 'classnames'

import styles from './Band.module.scss'

/**
 * docs/public-redesign/components.md "Band": a full-width off-white section with a serif heading,
 * a line, and the action under them (owner, 2026-11-13: no longer on the right): "Walk through the
 * exhibition", the feedback band, "See the work for yourself", "Many more works are available as
 * prints".
 */
export const Band = ({
  heading,
  line,
  action,
  align = 'start',
}: {
  heading: string
  line?: ReactNode
  action?: ReactNode
  /** `center`: centered (the homepage's feedback band); `start`: on the left. */
  align?: 'start' | 'center'
}) => (
  // `data-band`: PageLayout drops its bottom padding when a page ends on a band.
  <section className={styles.band} data-band="">
    <div className={c(styles.inner, align === 'center' && styles.center)}>
      <div className={styles.text}>
        <h2 className={styles.heading}>{heading}</h2>
        {line && <p className={styles.line}>{line}</p>}
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  </section>
)
