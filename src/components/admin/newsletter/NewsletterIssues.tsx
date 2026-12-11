'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { RowMenu } from '@/components/admin/ui/RowMenu'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'

import { call, wordsOf } from './api'
import { NewIssueDialog } from './NewIssueDialog'
import type { PickContent } from './pick'

import styles from './Newsletter.module.scss'

export type IssueRow = {
  id: string
  slug: string
  subject: string
  status: 'draft' | 'sending' | 'sent'
  /** Sent on, or started on ("Dec 11, 2026"). */
  day: string
  sent: number
  failed: number
  unsubscribed: number
}

const PILLS = {
  draft: { label: 'Draft', tone: 'gray' },
  sending: { label: 'Sending', tone: 'amber' },
  sent: { label: 'Sent', tone: 'green', dot: true },
} as const

const NO_SUBJECT = 'No subject yet'

const result = (row: IssueRow) =>
  row.status === 'draft'
    ? ''
    : [
        `Sent to ${row.sent}`,
        ...(row.failed ? [`${row.failed} failed`] : []),
        `Unsubscribed ${row.unsubscribed}`,
      ].join(' · ')

/** Admin · Gallery › Newsletter (docs/newsletter N5): the issues, and New issue. */
export function NewsletterIssues({ rows, content }: { rows: IssueRow[]; content: PickContent }) {
  const router = useRouter()
  const [starting, setStarting] = useState(false)
  const [deleting, setDeleting] = useState<IssueRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const duplicate = async (row: IssueRow) => {
    setError('')
    try {
      const { id } = await call<{ id: string }>('issues', 'POST', { duplicateOf: row.id })
      router.push(`/admin/newsletter/${id}`)
    } catch (failure) {
      setError(wordsOf(failure))
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    setError('')
    try {
      await call(`issues/${deleting.id}`, 'DELETE')
      router.refresh()
    } catch (failure) {
      setError(wordsOf(failure))
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Gallery"
        title="Newsletter"
        description="News of new exhibitions and artists, and the occasional special announcement."
        actions={
          <Button
            variant="primary"
            font="dashboard"
            size="regular"
            className={styles.button}
            label="New issue"
            onClick={() => setStarting(true)}
          />
        }
      />

      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      <ListPanel label="Issues" count={`${rows.length} ${rows.length === 1 ? 'issue' : 'issues'}`}>
        {rows.length === 0 ? (
          <EmptyState title="No issues yet" text="Start one from a new exhibition or artist." />
        ) : (
          <DataTable className={styles.table}>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Status</th>
                <th>Date</th>
                <th>Result</th>
                <th className={styles.actionsHead}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const name = row.subject || NO_SUBJECT
                return (
                  <tr key={row.id} className={styles.row}>
                    <td className={styles.cellSubject}>
                      <Link href={`/admin/newsletter/${row.id}`} className={styles.subject}>
                        {name}
                      </Link>
                    </td>
                    <td className={styles.cellStatus}>
                      <StatusPill {...PILLS[row.status]} />
                    </td>
                    <td className={styles.cellDay}>{row.day}</td>
                    <td className={styles.cellResult}>{result(row)}</td>
                    <td className={styles.cellAction}>
                      <RowMenu
                        label={`Actions for ${name}`}
                        groups={[
                          {
                            items: [
                              {
                                id: 'duplicate',
                                label: 'Duplicate',
                                onSelect: () => void duplicate(row),
                              },
                              ...(row.status === 'draft'
                                ? []
                                : [
                                    {
                                      id: 'view',
                                      label: 'View on the site',
                                      onSelect: () =>
                                        window.open(
                                          `/newsletter/${row.slug}`,
                                          '_blank',
                                          'noopener',
                                        ),
                                    },
                                  ]),
                            ],
                          },
                          {
                            items:
                              row.status === 'draft'
                                ? [
                                    {
                                      id: 'delete',
                                      label: 'Delete draft…',
                                      tone: 'danger',
                                      onSelect: () => setDeleting(row),
                                    },
                                  ]
                                : [],
                          },
                        ]}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        )}
      </ListPanel>

      {starting && <NewIssueDialog content={content} onClose={() => setStarting(false)} />}

      {deleting && (
        <AdminConfirmModal
          title="Delete this draft?"
          message={`“${deleting.subject || NO_SUBJECT}” is removed for good. Nobody received it.`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          destructive
          focusCancel
          busy={busy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
