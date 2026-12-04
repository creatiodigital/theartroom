'use client'

import type { DragEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'

import styles from './locks.module.scss'

/**
 * Turns an editor off at once while it's read-only (docs/gallerists G3): a <fieldset disabled>
 * (every input, select and button inside) that takes no part in the layout, and, for what a
 * fieldset doesn't reach, it swallows drops, drag starts (pointer and keyboard) and clicks on
 * anything but a link: drop zones, sortable handles, clickable divs. Links stay live; rich text
 * needs its own `editable={false}` (contenteditable isn't a form field).
 */
export function ReadOnlyScope({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  const stop = (event: DragEvent | PointerEvent) => {
    if (!readOnly) return
    event.preventDefault()
    event.stopPropagation()
  }
  const stopClick = (event: MouseEvent) => {
    if (!readOnly) return
    if ((event.target as Element | null)?.closest?.('a[href]')) return
    event.preventDefault()
    event.stopPropagation()
  }
  // Enter / Space on a role="button" div (a drop zone, a drag handle). Tab still moves focus.
  const stopKey = (event: KeyboardEvent) => {
    if (!readOnly || (event.key !== 'Enter' && event.key !== ' ')) return
    if ((event.target as Element | null)?.closest?.('a[href]')) return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <fieldset
      className={styles.scope}
      disabled={readOnly}
      onDragOverCapture={stop}
      onDropCapture={stop}
      onPointerDownCapture={readOnly ? (event) => event.stopPropagation() : undefined}
      onClickCapture={stopClick}
      onKeyDownCapture={stopKey}
    >
      {children}
    </fieldset>
  )
}
