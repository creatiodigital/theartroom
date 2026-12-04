'use client'

import { useId, useState } from 'react'

import Modal from '@/components/ui/Modal/Modal'
import { Button } from '@/components/ui/Button'
import { clockTime } from '@/lib/gallerists/locks'

import { draftAsText, htmlToText, type LocalDraft } from './localDraft'
import styles from './locks.module.scss'

/**
 * "Your unsaved changes" (lock-states.dc.html §4, View my draft): what this device kept of an
 * editor's unsaved fields, with Copy text and Discard draft. × only, top right.
 */
export function LocalDraftPanel({
  draft,
  recordNoun,
  onDiscard,
  onClose,
}: {
  draft: LocalDraft
  /** "exhibition": "not saved to the exhibition". */
  recordNoun: string
  onDiscard: () => void
  onClose: () => void
}) {
  const titleId = useId()
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draftAsText(draft))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Modal tone="admin" titleId={titleId} showClose maxWidth="560px" onClose={onClose}>
      <div className={styles.panel}>
        <div>
          <h2 id={titleId} className={styles.panelTitle}>
            Your unsaved changes
          </h2>
          <p className={styles.panelMeta}>
            Kept on this device since {clockTime(draft.savedAt)} · not saved to the {recordNoun}
          </p>
        </div>
        <ul className={styles.fields}>
          {draft.fields.map((field) => (
            <li key={field.key}>
              <span className={styles.fieldLabel}>{field.label}</span>
              <p className={styles.fieldValue}>
                {field.html ? htmlToText(field.value) : field.value}
              </p>
            </li>
          ))}
        </ul>
        <div className={styles.actions}>
          <Button variant="bare" font="dashboard" className={styles.button} onClick={copy}>
            Copy text
          </Button>
          <Button
            variant="bare"
            font="dashboard"
            className={styles.button}
            onClick={() => {
              onDiscard()
              onClose()
            }}
          >
            Discard draft
          </Button>
          {copied && (
            <span role="status" className={styles.copied}>
              Copied
            </span>
          )}
        </div>
      </div>
    </Modal>
  )
}
