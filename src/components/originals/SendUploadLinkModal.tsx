'use client'

import { useId, useState } from 'react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Button } from '@/components/ui/Button'
import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'
import { dayMonth } from '@/lib/originals/originalInfo'

import { makeUploadLink, tokenOfLink, type MadeLink } from './originalsApi'
import styles from './Originals.module.scss'

const LINK_DAYS = 7
const MESSAGE_MAX = 1000

/**
 * "Send upload link to Lucía" (docs/gallerists G5, originals-states §4): the artist gets a link to
 * upload the artwork's image at full size, no login. Send to + an optional message; or Copy the
 * link (made on the spot). Sending a new link cancels the previous one.
 */
export function SendUploadLinkModal({
  artworkId,
  artworkTitle,
  artistFirstName,
  held,
  onMade,
  onClose,
}: {
  artworkId: string
  artworkTitle: string
  artistFirstName: string
  /** A link this page already made (Copy), sent instead of a new one. */
  held: string | null
  onMade: (made: MadeLink) => void
  onClose: () => void
}) {
  const emailId = useId()
  const messageId = useId()
  const [sentTo, setSentTo] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState<string | null>(held)
  const [copied, setCopied] = useState(false)

  const until = dayMonth(new Date(Date.now() + LINK_DAYS * 24 * 60 * 60 * 1000).toISOString())

  const copy = async () => {
    setError('')
    try {
      let link = url
      if (!link) {
        const made = await makeUploadLink(artworkId, { message: message.trim() || undefined })
        link = made.url
        setUrl(made.url)
        onMade(made)
      }
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The link could not be copied.')
    }
  }

  const send = async () => {
    if (!sentTo.trim()) {
      setError('Enter the artist’s email address.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const made = await makeUploadLink(artworkId, {
        sentTo: sentTo.trim(),
        message: message.trim() || undefined,
        token: url ? tokenOfLink(url) : undefined,
      })
      onMade(made)
      if (made.emailFailed) {
        setBusy(false)
        setUrl(made.url)
        setError('The link is ready, but the email didn’t go out. Copy the link and send it yourself.')
        return
      }
      onClose()
    } catch (problem) {
      setBusy(false)
      setError(problem instanceof Error ? problem.message : 'The link could not be sent.')
    }
  }

  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={`Send upload link to ${artistFirstName}`}
      message={
        <div className={styles.linkForm}>
          <p className={styles.linkIntro}>
            {artistFirstName} gets a link to upload the image of <strong>{artworkTitle}</strong> at
            full size. No login needed.
          </p>
          <div className={page.field}>
            <label htmlFor={emailId} className={page.label}>
              Send to
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="off"
              className={page.input}
              value={sentTo}
              onChange={(event) => setSentTo(event.target.value)}
            />
          </div>
          <div className={page.field}>
            <label htmlFor={messageId} className={page.label}>
              Message (optional)
            </label>
            <textarea
              id={messageId}
              rows={3}
              className={page.textarea}
              value={message}
              maxLength={MESSAGE_MAX}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
          <div className={styles.copyRow}>
            <span className={page.label}>Or copy the link</span>
            <Button
              variant="secondary"
              font="dashboard"
              onClick={() => void copy()}
              label={copied ? 'Copied' : 'Copy'}
            />
          </div>
          <p className={page.help}>
            Works once, for one file, until {until}. Sending a new link cancels this one.
          </p>
        </div>
      }
      warning={error || undefined}
      confirmLabel="Send link"
      busyLabel="Sending…"
      busy={busy}
      onConfirm={() => void send()}
      onCancel={onClose}
    />
  )
}
