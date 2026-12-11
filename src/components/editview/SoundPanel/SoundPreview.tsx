'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'
import { soundSize, soundTime, type ExhibitionSound } from '@/lib/exhibitionSound'

import styles from './SoundPanel.module.scss'

/**
 * The file and its preview (docs/background-sound BS2): at the volume and loop set below, only in
 * the editor. It stops when the panel closes. Nothing is downloaded until Play.
 */
export function SoundPreview({ sound }: { sound: ExhibitionSound }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(sound.durationSec)

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = sound.volume
  }, [sound.volume])

  useEffect(() => {
    const audio = audioRef.current
    return () => audio?.pause()
  }, [])

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) audio.play().catch(() => setPlaying(false))
    else audio.pause()
  }

  const share = length ? Math.min(1, at / length) : 0

  return (
    <div className={styles.file}>
      <audio
        ref={audioRef}
        src={sound.url}
        preload="none"
        loop={sound.loop}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          const { duration } = event.currentTarget
          if (Number.isFinite(duration)) setLength(duration)
        }}
      />
      <Button
        variant="bare"
        font="dashboard"
        className={styles.play}
        aria-label={playing ? 'Pause the preview' : 'Play the preview'}
        onClick={toggle}
      >
        {playing ? (
          <Pause size={18} weight="fill" aria-hidden />
        ) : (
          <Play size={18} weight="fill" aria-hidden />
        )}
      </Button>
      <span className={styles.fileText}>
        <span className={styles.fileName} title={sound.fileName}>
          {sound.fileName}
        </span>
        <span className={styles.bar} aria-hidden>
          <span className={styles.barFill} style={{ width: `${share * 100}%` }} />
        </span>
        <span className={styles.fileNumbers}>
          <span>{length ? `${soundTime(at)} / ${soundTime(length)}` : soundTime(at)}</span>
          <span>{soundSize(sound.bytes)}</span>
        </span>
      </span>
    </div>
  )
}
