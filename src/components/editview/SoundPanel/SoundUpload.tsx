'use client'

import { useId, type ReactNode } from 'react'
import { Waveform } from '@phosphor-icons/react'

import { PanelCard } from '@/components/editorChrome'
import { Button } from '@/components/ui/Button'
import {
  EXHIBITION_SOUND_MAX_BYTES,
  SOUND_CREDIT_MAX,
  SOUND_RIGHTS_TEXT,
  soundSize,
} from '@/lib/exhibitionSound'

import styles from './SoundPanel.module.scss'

type SoundUploadProps = {
  rights: boolean
  onRights: (rights: boolean) => void
  credit: string
  onCredit: (credit: string) => void
  onChoose: () => void
  /** A file was just refused: why, above the form. */
  refused: ReactNode
  /** The sound it would replace stays. Absent: there is none. */
  onKeep?: () => void
}

/**
 * Before a file, the first or another one: it needs the rights confirmed and a credit (owner,
 * 2026-12-11: no copyright issues), then it can be chosen.
 */
export function SoundUpload({
  rights,
  onRights,
  credit,
  onCredit,
  onChoose,
  refused,
  onKeep,
}: SoundUploadProps) {
  const rightsId = useId()
  const creditId = useId()

  return (
    <PanelCard level="card">
      {refused}
      <label htmlFor={rightsId} className={styles.rights}>
        <input
          id={rightsId}
          type="checkbox"
          className={styles.check}
          checked={rights}
          onChange={(event) => onRights(event.target.checked)}
        />
        <span>{SOUND_RIGHTS_TEXT}</span>
      </label>
      <div className={styles.field}>
        <label htmlFor={creditId} className={styles.label}>
          Credit
        </label>
        <input
          id={creditId}
          type="text"
          className={styles.input}
          value={credit}
          maxLength={SOUND_CREDIT_MAX}
          placeholder="Music: title, artist"
          aria-describedby={`${creditId}-note`}
          onChange={(event) => onCredit(event.target.value)}
        />
        <span id={`${creditId}-note`} className={styles.note}>
          Whose sound it is, and its license if it has one. Shown to visitors.
        </span>
      </div>
      <div className={styles.drop}>
        {!refused && (
          <>
            <Waveform size={28} weight="light" aria-hidden />
            <span className={styles.dropTitle}>Upload a sound</span>
            <span className={styles.note}>
              MP3 or M4A, up to {soundSize(EXHIBITION_SOUND_MAX_BYTES)}.
            </span>
          </>
        )}
        <Button
          variant="bare"
          font="dashboard"
          className={styles.dark}
          disabled={!rights || !credit.trim()}
          onClick={onChoose}
        >
          {refused ? 'Choose another file' : 'Choose a file'}
        </Button>
      </div>
      {onKeep && (
        <div className={styles.single}>
          <Button variant="bare" font="dashboard" className={styles.outline} onClick={onKeep}>
            Keep the current sound
          </Button>
        </div>
      )}
    </PanelCard>
  )
}
