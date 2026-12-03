'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle, LockSimple, PaperPlaneTilt } from '@phosphor-icons/react'

import { Callout } from '@/components/admin/ui/Callout'
import { Button } from '@/components/ui/Button'
import { dayMonth, originalLine, type OriginalInfo } from '@/lib/originals/originalInfo'

import { DownloadOriginalButton } from './DownloadOriginalButton'
import {
  cancelUploadLink,
  fetchUploadLink,
  type MadeLink,
  type UploadLinkSummary,
} from './originalsApi'
import styles from './Originals.module.scss'
import { SendUploadLinkModal } from './SendUploadLinkModal'

/**
 * The artwork image's original (docs/gallerists G5, decision 7; originals-artwork,
 * originals-states): ONE upload, the image itself at full size. Under the image uploader:
 *  - "Original received" (file, px, size, who, when) for everyone; Download original for the
 *    admin only (logged), "Kept private for printing. It can't be downloaded." for anyone else.
 *  - The upload link for the artist (admin, or a gallerist as the artist): Send upload link to
 *    Lucía while nothing is in; then "Upload link sent to Lucía on 30 Nov · works until 7 Dec"
 *    with Copy link (while this page holds it; after a reload New link, Q-G16) and Cancel link.
 *  - "One upload, kept private" for anyone but the admin.
 */
export function OriginalPanel({
  artworkId,
  artworkTitle,
  artistFirstName,
  original,
  thumbUrl,
  isAdmin,
  canSendLink,
  disabled = false,
}: {
  artworkId: string
  artworkTitle: string
  artistFirstName: string
  original: OriginalInfo | null
  /** The web image, as the card's thumbnail. */
  thumbUrl: string | null
  isAdmin: boolean
  canSendLink: boolean
  /** Read-only (someone else is editing, G3). */
  disabled?: boolean
}) {
  const [link, setLink] = useState<UploadLinkSummary | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const load = useCallback(async () => setLink(await fetchUploadLink(artworkId)), [artworkId])
  // Again whenever a new original comes in: a link that was used is gone. Keyed on its values,
  // not the object (the editor makes a new one each render).
  const originalStamp = original
    ? `${original.uploadedAt}:${original.width}x${original.height}`
    : ''
  useEffect(() => {
    if (canSendLink) void load()
  }, [canSendLink, load, originalStamp])

  const made = (result: MadeLink) => {
    setHeld(result.url)
    setLink(result.link)
  }

  const copy = async () => {
    if (!held) return
    try {
      await navigator.clipboard.writeText(held)
      setCopied(true)
    } catch {
      setProblem('The link could not be copied.')
    }
  }

  const cancel = async () => {
    setProblem(null)
    try {
      await cancelUploadLink(artworkId)
      setLink(null)
      setHeld(null)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The link could not be canceled.')
    }
  }

  return (
    <div className={styles.panel}>
      {original && (
        <div className={styles.card}>
          {thumbUrl && <img src={thumbUrl} alt="" className={styles.thumb} />}
          <span className={styles.facts}>
            <span className={styles.received}>
              <CheckCircle size={16} weight="fill" aria-hidden />
              Original received
            </span>
            <span className={styles.name}>{original.fileName ?? 'Original file'}</span>
            <span className={styles.line}>{originalLine(original)}</span>
          </span>
          {isAdmin ? (
            <DownloadOriginalButton artworkId={artworkId} />
          ) : (
            <span className={styles.private}>
              <LockSimple size={14} aria-hidden />
              Kept private for printing. It can’t be downloaded.
            </span>
          )}
        </div>
      )}
      {original && (
        <p className={styles.hint}>
          Replace uploads a new original: the visitors’ image and the print sizes are made again
          from it.
        </p>
      )}

      {canSendLink && link && (
        <div className={styles.linkState}>
          <PaperPlaneTilt size={16} weight="light" aria-hidden />
          <span className={styles.linkText}>
            <strong>
              {link.sentTo ? `Upload link sent to ${artistFirstName}` : 'Upload link made'}
            </strong>{' '}
            on {dayMonth(link.createdAt)} · works until {dayMonth(link.expiresAt)}
            {/* Q-G16: only a hash of the link is stored, so after a reload it can't be shown. */}
            {!held && (
              <span className={styles.linkNote}>
                We don’t keep the link itself, for safety. A new link replaces this one.
              </span>
            )}
          </span>
          {held ? (
            <Button
              variant="secondary"
              font="dashboard"
              disabled={disabled}
              onClick={() => void copy()}
              label={copied ? 'Copied' : 'Copy link'}
            />
          ) : (
            <Button
              variant="secondary"
              font="dashboard"
              disabled={disabled}
              onClick={() => setSending(true)}
              label="New link"
            />
          )}
          <Button
            variant="secondary"
            font="dashboard"
            disabled={disabled}
            onClick={() => void cancel()}
            label="Cancel link"
          />
        </div>
      )}

      {canSendLink && !link && !original && (
        <div className={styles.offer}>
          <span>
            Better: let {artistFirstName} upload it, so the file never passes through you.
          </span>
          <Button
            variant="secondary"
            font="dashboard"
            iconLeft={<PaperPlaneTilt size={16} weight="light" aria-hidden />}
            disabled={disabled}
            onClick={() => setSending(true)}
            label={`Send upload link to ${artistFirstName}`}
          />
        </div>
      )}

      {problem && <Callout tone="red">{problem}</Callout>}

      {!isAdmin && (
        <Callout tone="plain" title="One upload, kept private">
          The file you upload is the original. We make the smaller image visitors see from it, and
          the print sizes. The original itself stays private, for printing only: nobody can download
          it here, only The Art Room.
        </Callout>
      )}

      {sending && (
        <SendUploadLinkModal
          artworkId={artworkId}
          artworkTitle={artworkTitle}
          artistFirstName={artistFirstName}
          held={held}
          onMade={made}
          onClose={() => setSending(false)}
        />
      )}
    </div>
  )
}
