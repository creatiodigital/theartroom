'use client'

import { useEffect, useRef } from 'react'
import c from 'classnames'
import { Waveform, WaveformSlash, X } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'
import { Text } from '@/components/ui/Typography'

import view from '../ExhibitionView.module.scss'
import { RoomSwitch } from '../RoomControls/RoomSwitch'
import styles from './SoundWindow.module.scss'

type SoundWindowProps = {
  on: boolean
  onChange: (on: boolean) => void
  /** Enter the exhibition; × and a press outside do the same, with the switch as it is. */
  onEnter: () => void
  credit: string | null
  /** Some works have their own sound or video too. */
  worksToo: boolean
}

/**
 * "Listen while you visit" (docs/background-sound BS3, designs/visitor-sound): over the room on
 * every entry, in place of the Sound & Video notice. The switch starts off, always.
 */
export const SoundWindow = ({ on, onChange, onEnter, credit, worksToo }: SoundWindowProps) => {
  const enterRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    enterRef.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className={view.infoOverlay} onClick={onEnter}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-sound-title"
        aria-describedby="room-sound-text"
        className={c(view.infoPanel, styles.window)}
        onClick={(event) => event.stopPropagation()}
      >
        <Button
          variant="ghost"
          onClick={onEnter}
          className={view.infoPanelClose}
          aria-label="Close"
        >
          <X size={20} weight="light" aria-hidden />
        </Button>
        <Waveform size={32} weight="light" aria-hidden className={styles.icon} />
        <Text as="h2" id="room-sound-title" size="lg" font="sans" className={view.welcomeTitle}>
          Listen while you visit
        </Text>
        <Text as="p" id="room-sound-text" size="sm" className={view.welcomeText}>
          This exhibition comes with sound. Turn it on, or visit in silence. You can change it at
          any time in the menu, top right.
        </Text>
        {credit && <p className={styles.small}>{credit}</p>}
        <Button
          variant="bare"
          role="switch"
          aria-checked={on}
          className={styles.row}
          onClick={() => onChange(!on)}
        >
          {on ? (
            <Waveform size={20} weight="light" aria-hidden />
          ) : (
            <WaveformSlash size={20} weight="light" aria-hidden />
          )}
          Exhibition sound
          <RoomSwitch on={on} />
        </Button>
        {worksToo && <p className={styles.small}>Some works also have their own sound or video.</p>}
        <Button
          ref={enterRef}
          variant="primary"
          size="regularSquared"
          label="Enter the exhibition"
          className={styles.enter}
          onClick={onEnter}
        />
      </div>
    </div>
  )
}
