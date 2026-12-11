import type { ReactNode } from 'react'
import { CheckCircle } from '@phosphor-icons/react'

import styles from './CheckYourInbox.module.scss'

const Answer = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={styles.box}>
    <CheckCircle size={20} aria-hidden className={styles.icon} />
    <div className={styles.words}>
      <p className={styles.title}>{title}</p>
      <p className={styles.line}>{children}</p>
    </div>
  </div>
)

/** After asking to subscribe. */
export const CheckYourInbox = ({ email }: { email: string }) => (
  <Answer title="Check your inbox">
    We’ve sent a link to {email}. Click it to confirm your subscription.
  </Answer>
)

/** After asking with an address that's on the list already (owner, 2026-12-11). */
export const AlreadySubscribed = ({ email }: { email: string }) => (
  <Answer title="You’re already subscribed">
    We’ll write to {email} when there’s a new exhibition or artist.
  </Answer>
)
