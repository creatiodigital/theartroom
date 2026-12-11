'use client'

import { useEffect, useRef, useState } from 'react'

import { ArrowLink } from '@/components/ui/ArrowLink'
import { Button } from '@/components/ui/Button'
import { ContentFrame } from '@/components/ui/ContentPage/ContentFrame'
import { track } from '@/lib/analytics/track'
import { trackOnce } from '@/lib/analytics/events'

import { CheckYourInbox } from './CheckYourInbox'
import styles from './NewsletterPages.module.scss'

/**
 * The pages behind the newsletter emails' links (docs/newsletter N2, N3, N7;
 * designs/newsletter-pages.dc.html). Nothing sent to analytics ever carries the token or the
 * address.
 */

const FAILED = 'Something went wrong. Please try again.'

const post = async (action: 'confirm' | 'unsubscribe' | 'resubscribe', body: object) => {
  try {
    const res = await fetch(`/api/newsletter/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return res.ok ? 'done' : res.status === 410 ? 'expired' : 'failed'
  } catch {
    return 'failed'
  }
}

const CurrentExhibitions = () => <ArrowLink href="/exhibitions">See current exhibitions</ArrowLink>

export const ExpiredPage = ({ page }: { page: 'confirm' | 'unsubscribe' }) => {
  useEffect(() => {
    track('newsletter_link_expired', { page })
  }, [page])

  return (
    <ContentFrame title="This link has expired">
      <div className={styles.text}>
        <p className={styles.line}>
          Links in our emails last 7 days. To subscribe, use the form at the foot of any page.
        </p>
        <ArrowLink href="/">Go to the home page</ArrowLink>
      </div>
    </ContentFrame>
  )
}

/** Opened from the confirmation email: it confirms itself, in a real browser (a scanner's GET doesn't). */
export const ConfirmPage = ({
  token,
  confirmKey,
  confirmed,
}: {
  token: string
  confirmKey: string
  confirmed: boolean
}) => {
  const [state, setState] = useState<'asking' | 'done' | 'expired' | 'failed'>(
    confirmed ? 'done' : 'asking',
  )
  const asked = useRef(false)

  const confirm = async () => {
    setState('asking')
    setState(await post('confirm', { token, key: confirmKey }))
  }

  useEffect(() => {
    if (confirmed || asked.current) return
    asked.current = true
    void post('confirm', { token, key: confirmKey }).then(setState)
  }, [confirmed, token, confirmKey])

  useEffect(() => {
    if (state === 'done') trackOnce('newsletter_confirm', 'newsletter_confirm')
  }, [state])

  if (state === 'expired') return <ExpiredPage page="confirm" />

  return (
    <ContentFrame title={state === 'done' ? 'You’re subscribed' : 'Confirm your subscription'}>
      <div className={styles.text} aria-live="polite">
        {state === 'done' && (
          <>
            <p className={styles.line}>
              Thank you. We’ll write when there’s a new exhibition or artist, and only then.
            </p>
            <CurrentExhibitions />
          </>
        )}
        {state === 'asking' && <p className={styles.line}>One moment…</p>}
        {state === 'failed' && (
          <>
            <p className={styles.error} role="alert">
              {FAILED}
            </p>
            <Button
              size="regularSquared"
              className={styles.button}
              label="Confirm subscription"
              onClick={confirm}
            />
          </>
        )}
      </div>
    </ContentFrame>
  )
}

const SubscribeAgain = ({ token, email }: { token: string; email: string }) => {
  const [state, setState] = useState<'idle' | 'asking' | 'done' | 'expired' | 'failed'>('idle')

  const ask = async () => {
    setState('asking')
    const result = await post('resubscribe', { token })
    if (result === 'done') track('newsletter_resubscribe')
    setState(result)
  }

  if (state === 'done') {
    return (
      <div role="status">
        <CheckYourInbox email={email} />
      </div>
    )
  }
  return (
    <>
      <p className={styles.again}>
        Changed your mind?
        <Button
          variant="bare"
          className={styles.againLink}
          label="Subscribe again"
          onClick={ask}
          disabled={state === 'asking'}
        />
      </p>
      {(state === 'failed' || state === 'expired') && (
        <p className={styles.error} role="alert">
          {state === 'failed' ? FAILED : 'To subscribe, use the form at the foot of any page.'}
        </p>
      )}
    </>
  )
}

/** One button, then a plain goodbye (owner: "nothing kitsch"). */
export const UnsubscribePage = ({
  token,
  email,
  issue,
  gone,
}: {
  token: string
  email: string
  issue: string | null
  /** Off the list already. */
  gone: boolean
}) => {
  const [state, setState] = useState<'idle' | 'asking' | 'done' | 'expired' | 'failed'>(
    gone ? 'done' : 'idle',
  )

  useEffect(() => {
    if (!gone) track('newsletter_unsubscribe_view', { issue: issue ?? undefined })
  }, [gone, issue])

  const leave = async () => {
    setState('asking')
    const result = await post('unsubscribe', { token, issue })
    if (result === 'done') track('newsletter_unsubscribe', { issue: issue ?? undefined })
    setState(result)
  }

  if (state === 'expired') return <ExpiredPage page="unsubscribe" />

  return (
    <ContentFrame title={state === 'done' ? 'You’re unsubscribed' : 'Unsubscribe'}>
      <div className={styles.text} aria-live="polite">
        {state === 'done' ? (
          <>
            <p className={styles.line}>You won’t receive any more emails from us.</p>
            <p className={styles.line}>
              Thank you for following the gallery. Our exhibitions stay open, whenever you’d like to
              visit.
            </p>
            <CurrentExhibitions />
            <SubscribeAgain token={token} email={email} />
          </>
        ) : (
          <>
            <p className={styles.line}>
              Stop emails from The Art Room to <strong>{email}</strong>?
            </p>
            <Button
              size="regularSquared"
              className={styles.button}
              label="Unsubscribe"
              onClick={leave}
              disabled={state === 'asking'}
            />
            {state === 'failed' && (
              <p className={styles.error} role="alert">
                {FAILED}
              </p>
            )}
          </>
        )}
      </div>
    </ContentFrame>
  )
}
