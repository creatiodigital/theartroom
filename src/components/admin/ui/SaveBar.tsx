'use client'

import { Check } from '@phosphor-icons/react'

import c from 'classnames'

import { Button } from '@/components/ui/Button'
import { UPLOAD_STALL_MS } from '@/lib/upload/putWithProgress'

import styles from './SaveBar.module.scss'

/** docs/gallerists Q-G17 (originals-states.dc.html §3): a file on its way while Save runs. */
export type SaveBarUpload =
  | {
      /** The file travels: its name, bytes and the time left; Cancel upload. */
      stage: 'sending'
      fileName: string
      loaded: number
      total: number
      /** Estimated; null until there's enough to tell. */
      secondsLeft: number | null
      onCancel: () => void
    }
  | {
      /** No bytes for 30 seconds: the bar turns amber; Cancel upload and Try again. */
      stage: 'stalled'
      loaded: number
      total: number
      onCancel: () => void
      onRetry: () => void
    }
  /** In storage: the server makes the visitors' image and the print sizes (no bar). */
  | { stage: 'processing' }

const MB = 1024 * 1024

/** "112 of 182 MB"; one decimal for files under 10 MB. */
const megabytes = (loaded: number, total: number) => {
  const digits = total < 10 * MB ? 1 : 0
  return `${(loaded / MB).toFixed(digits)} of ${(total / MB).toFixed(digits)} MB`
}

const timeLeft = (seconds: number | null) => {
  if (seconds === null) return ''
  if (seconds < 45) return 'Less than a minute left. '
  const minutes = Math.round(seconds / 60)
  return `About ${minutes} minute${minutes === 1 ? '' : 's'} left. `
}

type SaveBarProps = {
  /** The form differs from its last loaded or saved values. */
  dirty: boolean
  saving: boolean
  /** The page's short "it saved" moment; shown as "Saved" only while nothing changed since. */
  saved?: boolean
  /** Omitted: no Discard button (artist.md: only where resetting is cheap). */
  onDiscard?: () => void
  /**
   * An always-enabled outline Cancel before Save, e.g. the artwork editor's way
   * back to the library (artist.md §3: "Cancel (today's behaviour)").
   */
  onCancel?: () => void
  /**
   * The content column the bar lines up with: 'form' 880px (default, the page
   * editor), 'list' the studio's 1080px column (the artwork editor).
   */
  width?: 'form' | 'list'
  /**
   * The last save was refused and nothing changed since (questions.md Q80): the status reads, in
   * red, "Not saved. Please try again." until the next accepted save or the next edit.
   */
  failed?: boolean
  /**
   * The red status text while `failed`, when a page knows more (e.g. the artwork editor's
   * "the new image was uploaded, the details were not"). Default "Not saved. Please try again."
   */
  failedMessage?: string
  /**
   * The status while nothing is unsaved, when a page has something else to say (Exhibition
   * settings, questions.md Q119: "The new name isn't saved yet: use Save name." while a name edit
   * is open). Default "All changes saved".
   */
  cleanMessage?: string
  /**
   * docs/gallerists G3: the editor is read-only ("Read-only while Maria is editing"). The status
   * says it; Save and Discard are gone (Cancel stays).
   */
  readOnlyMessage?: string
  /**
   * A file on its way while Save runs (the artwork editor's image): the status grows into a
   * progress row with Cancel upload, amber with Try again when it stalls, then "Making the
   * visitors' image and print sizes…". Discard and Cancel are gone while a file travels.
   */
  upload?: SaveBarUpload
} & (
  | { onSave: () => void; form?: undefined }
  | {
      /**
       * The id of the <form> Save submits: Save becomes its submit button (so the
       * form's own onSubmit runs, and Enter in its fields submits), with no onClick.
       */
      form: string
      onSave?: undefined
    }
)

/**
 * The save bar fixed to the bottom of the content area (gallery.md §2c,
 * designs/content-editor.dc.html): the unsaved state on the left, Discard and
 * Save on the right. Save is never disabled here; the page decides what it does.
 */
export function SaveBar({
  dirty,
  saving,
  saved,
  onSave,
  onDiscard,
  onCancel,
  width = 'form',
  failed,
  failedMessage = 'Not saved. Please try again.',
  cleanMessage = 'All changes saved',
  readOnlyMessage,
  upload,
  form,
}: SaveBarProps) {
  const readOnly = readOnlyMessage !== undefined
  const transfer = upload && upload.stage !== 'processing' ? upload : null
  if (transfer) {
    const stalled = transfer.stage === 'stalled'
    const percent = transfer.total > 0 ? Math.round((transfer.loaded / transfer.total) * 100) : 0
    return (
      <div
        role="region"
        aria-label="Save"
        className={c(styles.bar, width === 'list' && styles.list, stalled && styles.stalled)}
      >
        <div className={styles.inner}>
          <span className={styles.upload} role={stalled ? 'alert' : undefined}>
            <span className={styles.uploadHead}>
              <span className={styles.uploadTitle}>
                {stalled ? 'Upload isn’t moving' : `Uploading ${transfer.fileName}`}
              </span>
              <span className={styles.uploadBytes}>
                {megabytes(transfer.loaded, transfer.total)}
              </span>
            </span>
            <span
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className={styles.track}
            >
              <span style={{ width: `${percent}%` }} />
            </span>
            <span className={styles.uploadNote}>
              {stalled
                ? `No progress for ${UPLOAD_STALL_MS / 1000} seconds. Check your connection, then try again. Nothing is saved yet.`
                : `${timeLeft(transfer.secondsLeft)}Keep this tab open.`}
            </span>
          </span>
          <div className={styles.actions}>
            <Button
              variant="bare"
              font="dashboard"
              className={styles.discard}
              onClick={transfer.onCancel}
            >
              Cancel upload
            </Button>
            {stalled ? (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.save}
                onClick={transfer.onRetry}
              >
                Try again
              </Button>
            ) : (
              <Button
                variant="bare"
                font="dashboard"
                className={c(styles.save, styles.busy)}
                disabled
              >
                Saving…
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div role="region" aria-label="Save" className={c(styles.bar, width === 'list' && styles.list)}>
      <div className={styles.inner}>
        {/* A refused save is an alert of its own, not a change of the polite status. */}
        {upload?.stage === 'processing' ? (
          <span role="status" className={styles.status}>
            <span className={styles.clean}>Making the visitors’ image and print sizes…</span>
          </span>
        ) : readOnly ? (
          <span role="status" className={styles.status}>
            <span className={styles.clean}>{readOnlyMessage}</span>
          </span>
        ) : failed ? (
          <span role="alert" className={c(styles.status, styles.failed)}>
            {failedMessage}
          </span>
        ) : (
          <span role="status" className={styles.status}>
            {dirty ? (
              <span className={styles.unsaved}>
                <span className={styles.dot} aria-hidden />
                Unsaved changes
              </span>
            ) : (
              <span className={styles.clean}>{cleanMessage}</span>
            )}
          </span>
        )}
        <div className={styles.actions}>
          {onDiscard && !readOnly && (
            <Button
              variant="bare"
              font="dashboard"
              className={styles.discard}
              onClick={onDiscard}
              disabled={!dirty || saving}
            >
              Discard
            </Button>
          )}
          {onCancel && (
            <Button variant="bare" font="dashboard" className={styles.discard} onClick={onCancel}>
              Cancel
            </Button>
          )}
          {!readOnly && (
            <Button
              variant="bare"
              font="dashboard"
              className={styles.save}
              type={form ? 'submit' : 'button'}
              form={form}
              onClick={form ? undefined : onSave}
            >
              {saving ? (
                'Saving…'
              ) : saved && !dirty ? (
                <>
                  <Check size={16} weight="bold" aria-hidden />
                  Saved
                </>
              ) : (
                'Save changes'
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
