'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/Button'

import styles from './ArtistAnswerForm.module.scss'

/**
 * The artist's two answers (docs/unique-sales UQ18): Yes, with the day it will be packed and ready
 * for pickup (from tomorrow), or No. Nothing is sent until "Send my answer".
 */

type Answer = 'available' | 'not_available'
type State = { step: 'choosing' | 'sending' | 'done' } | { step: 'refused'; error: string }

const FAILED = 'Something went wrong. Please try again.'

export const ArtistAnswerForm = ({ token, firstDay }: { token: string; firstDay: string }) => {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [day, setDay] = useState('')
  const [state, setState] = useState<State>({ step: 'choosing' })
  const [missingDay, setMissingDay] = useState(false)

  if (state.step === 'done') {
    return (
      <p className={styles.line} role="status">
        <strong>Thank you.</strong>{' '}
        {answer === 'available'
          ? 'We’ll send the buyer the offer, and write to you as soon as it’s paid.'
          : 'The piece is now marked unavailable. Switch it back on in your studio when it’s available.'}
      </p>
    )
  }

  const send = async () => {
    if (!answer) return
    if (answer === 'available' && !day) {
      setMissingDay(true)
      return
    }
    setState({ step: 'sending' })
    try {
      const res = await fetch('/api/original-sale/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          answer,
          ...(answer === 'available' && { pickupDate: day }),
        }),
      })
      if (res.ok) return setState({ step: 'done' })
      const body = (await res.json().catch(() => ({}))) as { error?: string }
      setState({ step: 'refused', error: body.error ?? FAILED })
    } catch {
      setState({ step: 'refused', error: FAILED })
    }
  }

  return (
    <div className={styles.form} aria-live="polite">
      <div className={styles.choices} role="group" aria-label="Your answer">
        <Button
          variant={answer === 'available' ? 'primary' : 'outline'}
          size="regularSquared"
          className={styles.choice}
          label="Yes, it’s available"
          aria-pressed={answer === 'available'}
          onClick={() => setAnswer('available')}
        />
        <Button
          variant={answer === 'not_available' ? 'primary' : 'outline'}
          size="regularSquared"
          className={styles.choice}
          label="No, it’s not available"
          aria-pressed={answer === 'not_available'}
          onClick={() => setAnswer('not_available')}
        />
      </div>
      {answer === 'available' && (
        <div className={styles.field}>
          <label htmlFor="pickup-day" className={styles.label}>
            Packed and ready for pickup on
          </label>
          <input
            id="pickup-day"
            type="date"
            className={styles.input}
            min={firstDay}
            value={day}
            aria-invalid={missingDay || undefined}
            aria-describedby={missingDay ? 'pickup-day-error' : undefined}
            onChange={(e) => {
              setDay(e.target.value)
              setMissingDay(false)
            }}
          />
          {missingDay && (
            <p id="pickup-day-error" className={styles.error}>
              Choose the day, from tomorrow on.
            </p>
          )}
        </div>
      )}
      {answer && (
        <Button
          size="regularSquared"
          className={styles.choice}
          label="Send my answer"
          disabled={state.step === 'sending'}
          onClick={send}
        />
      )}
      {state.step === 'refused' && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
    </div>
  )
}
