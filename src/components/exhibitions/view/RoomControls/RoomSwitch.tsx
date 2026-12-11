import c from 'classnames'

import styles from './RoomControls.module.scss'

/** The room's square on / off switch (its menu, "Listen while you visit"): the control says the state. */
export const RoomSwitch = ({ on }: { on: boolean }) => (
  <span className={c(styles.switch, on && styles.switchOn)} aria-hidden />
)
