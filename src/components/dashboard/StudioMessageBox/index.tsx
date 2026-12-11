'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { CheckCircle, EnvelopeSimple, PaperPlaneTilt } from '@phosphor-icons/react'

import { Button } from '@/components/ui/Button'

import page from '@/components/dashboard/StudioPanel/studioPage.module.scss'

import { useEffectiveUser } from '@/hooks/useEffectiveUser'
import { STUDIO_MESSAGE_MAX_LENGTH } from '@/lib/studioMessage/validateStudioMessage'
import { useGetUserQuery } from '@/redux/slices/userApi'

import styles from './StudioMessageBox.module.scss'

/** The reply time the owner sets before release (docs/artist-sales/README.md S3, S4). */
const REPLY_TIME = '[2 working days]'

const SEND_FAILED = 'Your message could not be sent. Please try again.'

/**
 * Who may send a studio message from this page: the account it is for (the artist viewed as, or
 * your own), when it is an artist's or an active gallerist's (the route refuses anyone else). An
 * admin on their own account gets null. Also asked by the guide's "Tell us" (docs/artist-guide GU5).
 */
export function useStudioMessageSender() {
  const { effectiveUser, isImpersonating, realUser } = useEffectiveUser()
  const { data: user } = useGetUserQuery(effectiveUser?.id ?? '', { skip: !effectiveUser?.id })
  // An admin viewing as a gallerist is her (`session.user`), not an impersonation.
  const gallerist = !isImpersonating && realUser?.galleristStatus === 'active'
  return user && (user.userType === 'artist' || gallerist) ? user : null
}

/**
 * "Have a question? Send us a message." (docs/artist-sales/README.md S4; studio home and How it
 * works). One text, emailed to the gallery with Reply-To = the artist; no chat, nothing stored.
 * Only for artists and gallerists (useStudioMessageSender). A failed send keeps the text in the box.
 *
 * docs/price-lock P3, P4: also opened in a window (AskUsDialog) from "Ask to change it" and "Ask
 * us", prefilled, the cursor at the end of the text.
 */
export function StudioMessageBox({
  initialMessage = '',
  look = 'card',
  titleId: givenTitleId,
}: {
  /** Prefilled text; with it, focus goes to the end of the text once the box shows. */
  initialMessage?: string
  /** card: the studio pages' white card; dialog: inside a window, no card of its own. */
  look?: 'card' | 'dialog'
  /** The title's id, when a window is named by it. */
  titleId?: string
} = {}) {
  const ownTitleId = useId()
  const titleId = givenTitleId ?? ownTitleId
  const fieldId = useId()
  const errorId = useId()
  const user = useStudioMessageSender()

  const [message, setMessage] = useState(initialMessage)
  const [submitted, setSubmitted] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The cursor at the end of a prefilled message. A frame later: a window moves focus to itself
  // when it opens, after this box's own effects have run.
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const focusAtEnd = !!user && initialMessage.length > 0
  useEffect(() => {
    if (!focusAtEnd) return
    const frame = requestAnimationFrame(() => {
      const field = fieldRef.current
      if (!field) return
      field.focus()
      field.setSelectionRange(field.value.length, field.value.length)
    })
    return () => cancelAnimationFrame(frame)
  }, [focusAtEnd])

  if (!user) return null
  const email = user.email

  const empty = message.trim().length === 0
  // Silent until the first Send; then the empty-box line clears as soon as there is text.
  const emptyError = submitted && empty ? 'Write your message first.' : null
  const shownError = emptyError ?? error

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    setError(null)
    if (empty || sending) return
    setSending(true)
    try {
      const res = await fetch('/api/studio/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      })
      if (res.ok) {
        setSent(true)
        setMessage('')
        setSubmitted(false)
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        // Words the route chose for the artist (too long, too many); otherwise the general line.
        const said = body?.error && body.error !== 'Invalid request.' ? body.error : null
        setError((res.status === 400 || res.status === 429) && said ? said : SEND_FAILED)
      }
    } catch {
      setError(SEND_FAILED)
    } finally {
      setSending(false)
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className={`${page.page} ${look === 'dialog' ? styles.inDialog : styles.box}`}
    >
      <div className={styles.head}>
        <span aria-hidden className={styles.icon}>
          <EnvelopeSimple size={20} weight="light" />
        </span>
        <div className={styles.titles}>
          <h2 id={titleId} className={styles.title}>
            Have a question? Send us a message.
          </h2>
          <p className={styles.sub}>
            Anything at all, big or small. It comes straight to us, and we&apos;ll reply by email.
          </p>
        </div>
      </div>

      {sent ? (
        <div role="status" className={styles.sent}>
          <span className={styles.sentText}>
            <CheckCircle size={18} weight="light" aria-hidden className={styles.sentIcon} />
            <span>
              <strong>Thank you, your message is on its way.</strong> We&apos;ll reply at {email}.
            </span>
          </span>
          <Button
            variant="bare"
            font="dashboard"
            className={styles.again}
            onClick={() => setSent(false)}
          >
            Send another
          </Button>
        </div>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <label htmlFor={fieldId} className="sr-only">
            Your message
          </label>
          <textarea
            ref={fieldRef}
            id={fieldId}
            rows={3}
            className={`${page.textarea} ${styles.textarea}`}
            placeholder="Write your message here"
            value={message}
            maxLength={STUDIO_MESSAGE_MAX_LENGTH}
            onChange={(e) => setMessage(e.target.value)}
            aria-invalid={emptyError ? true : undefined}
            aria-describedby={shownError ? errorId : undefined}
          />
          {shownError && (
            <p id={errorId} role="alert" className={styles.error}>
              {shownError}
            </p>
          )}
          <div className={styles.foot}>
            <span className={styles.note}>
              We&apos;ll reply to {email}, usually within {REPLY_TIME}.
            </span>
            <Button
              type="submit"
              variant="bare"
              font="dashboard"
              className={page.primary}
              disabled={sending}
            >
              <PaperPlaneTilt size={16} weight="light" aria-hidden />
              {sending ? 'Sending…' : 'Send message'}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
