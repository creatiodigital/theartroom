import c from 'classnames'

import { initialsOf } from '@/components/admin/ui/initials'

import styles from './Gallerist.module.scss'

/**
 * A note in the review flow (gallerist-home.dc.html "Note from Eduardo", review-submitted.dc.html
 * "Your message"): who, when, and the words as they were written (text, never HTML).
 */
export function StageNote({
  title,
  when,
  byName,
  byRole,
  note,
}: {
  title: string
  when: string
  byName: string
  /** 'admin' draws the dark avatar. */
  byRole: string
  note: string
}) {
  return (
    <div className={styles.note}>
      <span
        aria-hidden
        className={c(styles.noteAvatar, byRole === 'admin' && styles.noteAvatarAdmin)}
      >
        {initialsOf(byName)}
      </span>
      <div className={styles.noteBody}>
        <span className={styles.noteHead}>
          <strong>{title}</strong> · {when}
        </span>
        <p className={styles.noteText}>{note}</p>
      </div>
    </div>
  )
}
