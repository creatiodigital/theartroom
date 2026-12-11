'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Bar } from '@/components/admin/ui/Bar'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Panel } from '@/components/admin/ui/Panel'
import { StatCard } from '@/components/admin/ui/StatCard'
import { Button } from '@/components/ui/Button'
import type { IssueProgress } from '@/lib/newsletter/sendIssue'

import { call, wordsOf } from './api'
import { IssuePreview, type Inbox } from './IssuePreview'

import styles from './IssueEditor.module.scss'

const POLL_MS = 3_000

type SentIssueProps = {
  id: string
  slug: string
  /** "Dec 11, 2026". */
  day: string
  progress: IssueProgress
  inbox: Inbox
  html: string
}

/**
 * Admin · Newsletter › an issue that went out, or is going out (docs/newsletter N5, N7): how far,
 * how many, who failed, who left; read-only, with Duplicate.
 */
export function SentIssue({ id, slug, day, progress: first, inbox, html }: SentIssueProps) {
  const router = useRouter()
  const [progress, setProgress] = useState(first)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // A run that stopped by itself is started again, once a minute at most.
  const nudged = useRef(0)

  const { status, sent, failed, waiting, stopped, failures, unsubscribed } = progress
  const sending = status === 'sending'

  useEffect(() => {
    if (!sending) return
    let over = false
    const look = async () => {
      try {
        const next = await call<IssueProgress>(`issues/${id}`, 'GET')
        if (over) return
        setProgress(next)
        const due = Date.now() - nudged.current > 60_000
        if (next.status === 'sending' && next.stalled && !next.stopped && due) {
          nudged.current = Date.now()
          await call(`issues/${id}/send`, 'POST', { action: 'resume' })
        }
      } catch {
        // The next look tries again.
      }
    }
    const timer = setInterval(() => void look(), POLL_MS)
    return () => {
      over = true
      clearInterval(timer)
    }
  }, [id, sending])

  const run = async (action: 'resume' | 'retry') => {
    setBusy(true)
    setError('')
    try {
      await call(`issues/${id}/send`, 'POST', { action })
      nudged.current = Date.now()
      setProgress({
        ...progress,
        status: 'sending',
        stopped: null,
        ...(action === 'retry'
          ? { failed: 0, failures: [], waiting: waiting + failures.length }
          : {}),
      })
    } catch (failure) {
      setError(wordsOf(failure))
    } finally {
      setBusy(false)
    }
  }

  const duplicate = async () => {
    setBusy(true)
    setError('')
    try {
      const copy = await call<{ id: string }>('issues', 'POST', { duplicateOf: id })
      router.push(`/admin/newsletter/${copy.id}`)
    } catch (failure) {
      setError(wordsOf(failure))
      setBusy(false)
    }
  }

  const total = sent + failed + waiting
  const left = unsubscribed.page + unsubscribed.oneClick

  return (
    <div className={styles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Newsletter', href: '/admin/newsletter' }, { label: inbox.subject }]}
      />
      <AdminPageHeader
        eyebrow="Gallery"
        title={inbox.subject}
        description={sending ? `Sending since ${day}` : `Sent ${day}`}
        actions={
          <>
            <Button
              variant="secondary"
              font="dashboard"
              size="regular"
              className={styles.action}
              href={`/newsletter/${slug}`}
              newTab
              label="View on the site"
            />
            <Button
              variant="secondary"
              font="dashboard"
              size="regular"
              className={styles.action}
              label="Duplicate"
              disabled={busy}
              onClick={() => void duplicate()}
            />
          </>
        }
      />

      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      {sending && (
        <div className={styles.sending} role="status">
          <span className={styles.label}>
            {stopped ? 'Stopped at' : 'Sending…'} {sent} of {total}
          </span>
          <Bar value={sent} max={total} />
          {stopped && (
            <div className={styles.stopped}>
              <span>{stopped}</span>
              <Button
                variant="secondary"
                font="dashboard"
                size="regular"
                className={styles.action}
                label="Continue"
                disabled={busy}
                onClick={() => void run('resume')}
              />
            </div>
          )}
        </div>
      )}

      <div className={styles.columns}>
        <div className={styles.fields}>
          <div className={styles.numbers}>
            <StatCard label="Sent to" value={sent} />
            <StatCard label="Failed" value={failed} tone={failed ? 'amber' : 'plain'} />
            <StatCard
              label="Unsubscribed"
              value={left}
              hint={
                left
                  ? `${unsubscribed.page} on our page · ${unsubscribed.oneClick} in their mail app`
                  : undefined
              }
            />
          </div>

          {failures.length > 0 && (
            <Panel
              title="Failed"
              action={
                <Button
                  variant="secondary"
                  font="dashboard"
                  size="regular"
                  className={styles.action}
                  label="Retry"
                  disabled={busy}
                  onClick={() => void run('retry')}
                />
              }
            >
              <ul className={styles.failures}>
                {failures.map((failure) => (
                  <li key={failure.email} className={styles.failure}>
                    <span className={styles.pickedTitle}>{failure.email}</span>
                    <span className={styles.pickedLine}>{failure.error}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <IssuePreview inbox={inbox} html={html} />
      </div>
    </div>
  )
}
