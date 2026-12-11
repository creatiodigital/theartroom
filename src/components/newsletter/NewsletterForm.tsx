'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { WarningCircle } from '@phosphor-icons/react'

import { Honeypot } from '@/components/feedback/Honeypot'
import { Button } from '@/components/ui/Button'
import Input from '@/components/ui/Input/Input'
import { track } from '@/lib/analytics/track'
import { fetchOpeningToken } from '@/lib/feedback/fetchOpeningToken'
import { EMAIL_MAX_LENGTH, isSubscribableEmail, normalizeEmail } from '@/lib/newsletter/email'
import { NEWSLETTER_FORM } from '@/lib/newsletter/words'

import { AlreadySubscribed, CheckYourInbox } from './CheckYourInbox'
import styles from './NewsletterForm.module.scss'

const INVALID = 'Please enter a valid email address.'
const FAILED = 'Something went wrong. Please try again.'

/**
 * The server drops anything sent under 3 s after the form opened (the bots' speed). A person whose
 * browser fills the address in can be that quick, so the form waits the rest out before sending.
 */
const MIN_AGE_MS = 3_200
/** An opening time older than this is asked for again: the server refuses one 2 hours old. */
const MAX_AGE_MS = 60 * 60 * 1000

type Opening = { token: string; at: number }

const open = async (): Promise<Opening | null> => {
  const token = await fetchOpeningToken('/api/newsletter/subscribe')
  return token ? { token, at: Date.now() } : null
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The footer's Newsletter band (docs/newsletter N2; designs/footer-*.dc.html). */
export const NewsletterForm = () => {
  const [email, setEmail] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<{ email: string; subscribed: boolean } | null>(null)
  const opening = useRef<Promise<Opening | null> | null>(null)
  const id = useId()
  const errorId = `${id}-error`

  const start = () => {
    opening.current ??= open()
  }

  const openedInTime = async (): Promise<Opening | null> => {
    start()
    let opened = await opening.current
    if (!opened || Date.now() - opened.at > MAX_AGE_MS) {
      opening.current = open()
      opened = await opening.current
    }
    if (opened) await wait(Math.max(0, MIN_AGE_MS - (Date.now() - opened.at)))
    return opened
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (sending) return
    const address = normalizeEmail(email)
    if (!isSubscribableEmail(address)) {
      setError(INVALID)
      return
    }
    setSending(true)
    setError('')
    try {
      const opened = await openedInTime()
      if (!opened) {
        setError(FAILED)
        return
      }
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, website: honeypot, token: opened.token }),
      })
      if (!res.ok) {
        // Each opening works once: the next try asks for its own.
        opening.current = null
        setError(res.status === 400 ? INVALID : FAILED)
        return
      }
      const subscribed = ((await res.json()) as { subscribed?: boolean }).subscribed === true
      if (!subscribed) track('newsletter_subscribe', { source: 'footer' })
      setAnswer({ email: address, subscribed })
    } catch {
      opening.current = null
      setError(FAILED)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className={styles.newsletter} aria-labelledby={`${id}-title`}>
      <span className={styles.label}>{NEWSLETTER_FORM.label}</span>
      <h2 id={`${id}-title`} className={styles.title}>
        {NEWSLETTER_FORM.title}
      </h2>
      <p className={styles.line}>{NEWSLETTER_FORM.line}</p>

      {!answer && (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <Honeypot value={honeypot} onChange={setHoneypot} />
          <div className={styles.row}>
            <label htmlFor={`${id}-email`} className="sr-only">
              Email
            </label>
            <Input
              id={`${id}-email`}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              enterKeyHint="send"
              placeholder="Your email address"
              maxLength={EMAIL_MAX_LENGTH}
              size="bare"
              className={styles.fieldWrap}
              inputClassName={styles.field}
              value={email}
              onFocus={start}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) setError('')
              }}
              invalid={!!error}
              aria-describedby={error ? errorId : undefined}
            />
            <Button
              type="submit"
              size="regularSquared"
              className={styles.submit}
              label={sending ? 'One moment…' : NEWSLETTER_FORM.button}
              disabled={sending}
            />
          </div>
          {error && (
            <p id={errorId} className={styles.error} role="alert">
              <WarningCircle size={16} aria-hidden />
              {error}
            </p>
          )}
          <p className={styles.note}>{NEWSLETTER_FORM.note}</p>
        </form>
      )}

      {/* Always here, so a screen reader hears the answer when it arrives. */}
      <div role="status" className={styles.answer}>
        {answer &&
          (answer.subscribed ? (
            <AlreadySubscribed email={answer.email} />
          ) : (
            <CheckYourInbox email={answer.email} />
          ))}
      </div>
    </section>
  )
}
