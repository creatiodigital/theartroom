'use client'

import Link from 'next/link'
import { useId, type ReactNode } from 'react'
import type { Icon } from '@phosphor-icons/react'

import styles from './Home.module.scss'

export type Shortcut = {
  href: string
  icon: Icon
  title: string
  text: string
  cta: string
  /** Under a hairline, above the link (the Sales card): the amount and its line. */
  figures?: { amount: string; caption: string }
}

/**
 * One shortcut card of a home page (the studio's, artist.md §1; the gallerist's Sales card,
 * docs/gallerist-cut GC5): named by its title, its line read as the description.
 */
export function ShortcutCard({ shortcut }: { shortcut: Shortcut }) {
  const id = useId()
  const TileIcon = shortcut.icon
  const figures: ReactNode = shortcut.figures && (
    <span id={`${id}-figures`} className={styles.tileFigures}>
      <span className={styles.tileAmount}>{shortcut.figures.amount}</span>
      <span className={styles.tileCaption}>{shortcut.figures.caption}</span>
    </span>
  )
  return (
    <li>
      <Link
        href={shortcut.href}
        className={styles.tile}
        aria-labelledby={`${id}-title`}
        aria-describedby={shortcut.figures ? `${id}-text ${id}-figures` : `${id}-text`}
      >
        <span aria-hidden className={styles.tileIcon}>
          <TileIcon size={20} weight="light" />
        </span>
        <span id={`${id}-title`} className={styles.tileTitle}>
          {shortcut.title}
        </span>
        <span id={`${id}-text`} className={styles.tileText}>
          {shortcut.text}
        </span>
        {figures}
        <span className={styles.tileCta}>
          {shortcut.cta}
          <span aria-hidden> →</span>
        </span>
      </Link>
    </li>
  )
}
