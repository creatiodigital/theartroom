'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Pause, Play } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'

import styles from './Guide.module.scss'

export type GuideTourChapter = {
  src: string
  poster: string
  /** What it shows, for screen readers. */
  label: string
  /** Its article, which the line under the title links to while it plays. */
  title: string
  href: string
  seconds: number
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * "Start here" (designs/guide-home.dc.html; docs/artist-guide GU6, owner 2026-12-10: the articles'
 * own clips, one after another): the whole journey, walk, hang, write, light, set up, bake. Plays
 * only when pressed (never on its own, so reduced motion and slow connections keep the still); at
 * the end it is back at its first picture. The line under the title says which article is playing.
 */
export function GuideTour({ chapters }: { chapters: GuideTourChapter[] }) {
  const [index, setIndex] = useState(0)
  const [started, setStarted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)

  const total = chapters.reduce((sum, c) => sum + c.seconds, 0)
  const minutes = Math.max(1, Math.round(total / 60))
  const chapter = chapters[index]

  const toggle = () => {
    if (!video) return
    setStarted(true)
    // Refused in some power-saving modes: the poster stays, which is fine.
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }

  const next = () => {
    if (index + 1 < chapters.length) {
      setIndex(index + 1)
      return
    }
    setIndex(0)
    setStarted(false)
  }

  return (
    <section aria-labelledby="guide-tour" className={styles.tour}>
      <div className={styles.tourMedia}>
        {/* One element per chapter: the next one starts on its own once the tour is playing. */}
        <video
          key={chapter.src}
          ref={setVideo}
          className={styles.tourVideo}
          src={chapter.src}
          poster={chapter.poster}
          muted
          playsInline
          autoPlay={started}
          preload={started ? 'auto' : 'none'}
          aria-hidden
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={next}
        />
        <Button
          variant="bare"
          className={styles.clipToggle}
          aria-label={`${playing ? 'Pause' : 'Play'} the tour: ${chapter.label}`}
          onClick={toggle}
        >
          <span
            className={`${styles.clipButton} ${styles.tourButton} ${playing ? styles.clipButtonPlaying : ''}`}
            aria-hidden
          >
            {playing ? <Pause size={28} weight="fill" /> : <Play size={28} weight="fill" />}
          </span>
        </Button>
        <span className={styles.tourTime} aria-hidden>
          {started ? `${index + 1} / ${chapters.length}` : clock(total)}
        </span>
      </div>
      <div className={styles.tourText}>
        <span className={styles.tourEyebrow}>Start here</span>
        <h2 id="guide-tour" className={styles.tourTitle}>
          An exhibition, from empty room to ready
        </h2>
        <p className={styles.lead}>A {minutes}-minute tour of the whole journey.</p>
        {started && (
          <p className={styles.tourNow} aria-live="polite">
            Now: <Link href={chapter.href}>{chapter.title}</Link>
          </p>
        )}
      </div>
    </section>
  )
}
