import { CheckCircle } from '@phosphor-icons/react'

import styles from './CheckYourInbox.module.scss'

/** After asking to subscribe: the same words for every address, on the list already or not. */
export const CheckYourInbox = ({ email }: { email: string }) => (
  <div className={styles.box}>
    <CheckCircle size={20} aria-hidden className={styles.icon} />
    <div className={styles.words}>
      <p className={styles.title}>Check your inbox</p>
      <p className={styles.line}>
        We’ve sent a link to {email}. Click it to confirm your subscription.
      </p>
    </div>
  </div>
)
