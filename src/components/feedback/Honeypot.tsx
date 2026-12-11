import styles from './Honeypot.module.scss'

/**
 * The public forms' honeypot: hidden, out of the tab order and of screen readers. People never
 * fill it; the server silently drops anything that does (lib/feedback/botChecks). Its form must be
 * `position: relative`.
 */
export const Honeypot = ({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) => (
  <input
    type="text"
    name="website"
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className={styles.honeypot}
    tabIndex={-1}
    autoComplete="off"
    aria-hidden="true"
  />
)
