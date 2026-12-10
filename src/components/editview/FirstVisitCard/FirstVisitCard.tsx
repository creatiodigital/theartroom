'use client'

import { useId, useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import Image from 'next/image'
import { ArrowUpRight, Question, X } from '@phosphor-icons/react'

import { useEditorHelp } from '@/components/guide/EditorHelpContext'
import { Button } from '@/components/ui/Button'
import type { GuidePicture } from '@/content/guide/types'

import styles from './FirstVisitCard.module.scss'

// Q-G3 (owner): remembered in this browser, so it may show again on another device.
const SEEN_KEY = 'tar.guide.editorIntroSeen'

const readSeen = () => {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return true
  }
}
const keepSeen = () => {
  try {
    window.localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Storage refused (private mode): it shows again next time, which is fine.
  }
}
// Read once: the card only changes when this tab dismisses it.
const subscribe = () => () => {}

// A press or the wheel on the card stays on it: the room's camera never sees it (as ToolPanel).
const keepFromRoom = (event: SyntheticEvent) => event.stopPropagation()

/**
 * The 3D editor's first-visit card (docs/artist-guide GU3, designs/editor-help.dc.html): three
 * things to know and the way into the guide, bottom left beside the toolbar, shown until closed.
 * Over the page, never drawn into the 3D canvas.
 */
export function FirstVisitCard() {
  const help = useEditorHelp()
  // On the server and before reading: seen, so it never flashes.
  const seen = useSyncExternalStore(subscribe, readSeen, () => true)
  const [closed, setClosed] = useState(false)
  const titleId = useId()

  if (seen || closed || !help) return null

  const close = () => {
    keepSeen()
    setClosed(true)
  }
  const { walk, hang, draft } = help.firstVisit

  return (
    <section
      aria-labelledby={titleId}
      className={styles.card}
      data-panel-overlay
      onMouseDown={keepFromRoom}
      onPointerDown={keepFromRoom}
      onWheel={keepFromRoom}
    >
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          New here? Three things to know
        </h2>
        <Button
          variant="bare"
          font="dashboard"
          className={styles.close}
          aria-label="Close"
          onClick={close}
        >
          <X size={18} weight="light" aria-hidden />
        </Button>
      </div>
      <ol className={styles.things}>
        <Thing picture={walk} focus="50% 80%" title="Click the floor to walk">
          Drag to look around.
        </Thing>
        <Thing picture={hang} focus="70% 50%" title="Double-click a dashed wall">
          To hang your works on it.
        </Thing>
        <Thing picture={draft} focus="0% 100%" title="This view is a draft">
          Light and shadows are real only after you bake.
        </Thing>
      </ol>
      <div className={styles.foot}>
        <span className={styles.always}>
          Help is always in the toolbar
          <Question size={16} weight="light" aria-hidden />
        </span>
        <a
          className={styles.guide}
          href={help.home}
          target="_blank"
          rel="noopener noreferrer"
          onClick={close}
        >
          Open the guide
          <ArrowUpRight size={16} weight="bold" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </section>
  )
}

function Thing({
  picture,
  focus,
  title,
  children,
}: {
  picture?: GuidePicture
  /** The part of the screenshot that shows it (object-position). */
  focus: string
  title: string
  children: string
}) {
  return (
    <li className={styles.thing}>
      {picture ? (
        <Image
          className={styles.picture}
          src={picture.src}
          width={picture.width}
          height={picture.height}
          sizes="200px"
          // In view as soon as the card is (Next flags it as the page's largest picture).
          loading="eager"
          alt=""
          style={{ objectPosition: focus }}
        />
      ) : (
        <span className={styles.picture} aria-hidden />
      )}
      <span className={styles.thingTitle}>{title}</span>
      <span className={styles.thingLine}>{children}</span>
    </li>
  )
}
