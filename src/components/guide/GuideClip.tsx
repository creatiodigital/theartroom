'use client'

import { useRef, useState } from 'react'
import { Pause, Play } from '@phosphor-icons/react'
import c from 'classnames'

import { Button } from '@/components/ui/Button'

import styles from './Guide.module.scss'

/**
 * A clip (docs/artist-guide/designs/building-blocks.dc.html `<Clip>`): its poster frame with a
 * play button until pressed, then the silent loop; pressing again pauses it. It never plays on its
 * own, so reduced motion and slow connections get the still (the video loads only when played).
 */
export function GuideClip({
  src,
  poster,
  width,
  height,
  label,
  className,
}: {
  src: string
  poster: string
  width: number
  height: number
  /** What the clip shows, for screen readers (its caption is page text). */
  label: string
  className?: string
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)

  const toggle = () => {
    const element = video.current
    if (!element) return
    // Refused in some power-saving modes: the poster stays, which is fine.
    if (element.paused) element.play().catch(() => {})
    else element.pause()
  }

  return (
    <div
      className={c(styles.frame, styles.framePicture, className)}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <video
        ref={video}
        className={styles.picture}
        src={src}
        poster={poster}
        width={width}
        height={height}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <Button
        variant="bare"
        className={styles.clipToggle}
        aria-label={`${playing ? 'Pause' : 'Play'}: ${label}`}
        onClick={toggle}
      >
        <span className={c(styles.clipButton, playing && styles.clipButtonPlaying)} aria-hidden>
          {playing ? <Pause size={24} weight="fill" /> : <Play size={24} weight="fill" />}
        </span>
      </Button>
    </div>
  )
}
