'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'

import styles from './IssueEditor.module.scss'

export type Inbox = { sender: string; subject: string; preheader: string }

const VIEWS = [
  { id: 'desktop', label: 'Desktop' },
  { id: 'phone', label: 'Phone' },
] as const
type View = (typeof VIEWS)[number]['id']

/** How wide the email is drawn: its column and margins, or a phone's screen; then scaled to fit. */
const WIDTHS: Record<View, number> = { desktop: 624, phone: 390 }

/**
 * The issue as it goes out (docs/newsletter N5), scaled into the panel. The frame runs no scripts
 * (`sandbox`), and its links don't react: it is only to look at.
 */
export function IssuePreview({ inbox, html }: { inbox: Inbox; html: string }) {
  const [view, setView] = useState<View>('desktop')
  const [room, setRoom] = useState(0)
  const [height, setHeight] = useState(0)
  const pane = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const watching = useRef<ResizeObserver | null>(null)

  useEffect(() => {
    const box = pane.current
    if (!box) return
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => watching.current?.disconnect(), [])

  // The frame is as tall as the email, also once its pictures have loaded.
  const measure = useCallback(() => {
    const body = frame.current?.contentDocument?.body
    if (!body) return
    watching.current?.disconnect()
    watching.current = new ResizeObserver(() => setHeight(body.scrollHeight))
    watching.current.observe(body)
  }, [])

  const width = WIDTHS[view]
  const scale = room ? Math.min(1, room / width) : 0

  return (
    <div className={styles.preview}>
      <div className={styles.previewHead}>
        <span className={styles.label}>Preview</span>
        <SegmentedControl
          label="Preview size"
          options={VIEWS.map((option) => ({ ...option }))}
          value={view}
          onChange={setView}
        />
      </div>
      {/* Keyboard users scroll it too. */}
      <div className={styles.screen} tabIndex={0} role="region" aria-label="Preview">
        <div ref={pane} className={styles.pane}>
          <div className={styles.inbox}>
            <span className={styles.sender}>{inbox.sender}</span>
            <span className={styles.inboxSubject}>{inbox.subject || 'No subject yet'}</span>
            {inbox.preheader && <span>{inbox.preheader}</span>}
          </div>
          <div style={{ width: width * scale, height: height * scale }} className={styles.sheet}>
            <iframe
              ref={frame}
              title="The email"
              srcDoc={html}
              sandbox="allow-same-origin"
              tabIndex={-1}
              onLoad={measure}
              className={styles.frame}
              style={{ width, height, transform: `scale(${scale})` }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
