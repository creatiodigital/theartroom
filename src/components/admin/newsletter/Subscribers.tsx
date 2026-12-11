'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DownloadSimple, Trash } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { RowMenu } from '@/components/admin/ui/RowMenu'
import { SearchField } from '@/components/admin/ui/SearchField'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { StatCard } from '@/components/admin/ui/StatCard'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import type { SubscriberTab } from '@/lib/newsletter/subscriberList'

import styles from './Subscribers.module.scss'

const PAGE_PATH = '/admin/subscribers'

/** One person, as the server page hands it over (plain values only). */
export type SubscriberRow = {
  id: string
  email: string
  /** The tab's date: subscribed, asked or unsubscribed on ("Dec 11, 2026"). */
  since: string
  source: string
  lastSent: string | null
  /** Unsubscribed only: the newsletter whose link they used, and how. */
  from: string | null
  how: string | null
}

type SubscribersProps = {
  rows: SubscriberRow[]
  counts: Record<SubscriberTab, number>
  tab: SubscriberTab
  search: string
  /** People in the tab under the search, every page. */
  total: number
  page: number
  pages: number
}

const TABS: { id: SubscriberTab; label: string }[] = [
  { id: 'subscribed', label: 'Subscribed' },
  { id: 'pending', label: 'Waiting to confirm' },
  { id: 'unsubscribed', label: 'Unsubscribed' },
]

const PILLS = {
  subscribed: { label: 'Subscribed', tone: 'green', dot: true },
  pending: { label: 'Waiting to confirm', tone: 'amber' },
  unsubscribed: { label: 'Unsubscribed', tone: 'gray' },
} as const

const EMPTY: Record<SubscriberTab, { title: string; text: string }> = {
  subscribed: {
    title: 'No subscribers yet',
    text: 'People subscribe with the form at the foot of every page.',
  },
  pending: {
    title: 'Nobody is waiting',
    text: 'People who asked and haven’t clicked the link in their email yet.',
  },
  unsubscribed: {
    title: 'Nobody unsubscribed',
    text: 'People who left in the last 30 days.',
  },
}

const FAILED = "Couldn't delete. Please try again."

const people = (n: number) => `${n} ${n === 1 ? 'subscriber' : 'subscribers'}`

const hrefFor = (tab: SubscriberTab, search: string, page = 1) => {
  const params = new URLSearchParams()
  if (tab !== 'subscribed') params.set('status', tab)
  if (search) params.set('q', search)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `${PAGE_PATH}?${query}` : PAGE_PATH
}

/**
 * Admin · Gallery › Subscribers (docs/newsletter N5; designs/admin-subscribers.dc.html): who gets
 * the newsletter. The list comes from the server page; a delete refreshes it.
 */
export function Subscribers({ rows, counts, tab, search, total, page, pages }: SubscribersProps) {
  const router = useRouter()
  const [typed, setTyped] = useState(search)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [deleting, setDeleting] = useState<SubscriberRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  // The search box applies itself a moment after typing stops.
  useEffect(() => {
    const wanted = typed.trim().toLowerCase()
    if (wanted === search) return
    const timer = setTimeout(() => router.replace(hrefFor(tab, wanted), { scroll: false }), 400)
    return () => clearTimeout(timer)
  }, [typed, search, tab, router])

  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(''), 4000)
    return () => clearTimeout(timer)
  }, [success])

  // Only what the list shows now counts as selected.
  const chosen = rows.filter((row) => selected.has(row.id))

  const select = (id: string, on: boolean) =>
    setSelected((ids) => {
      const next = new Set(ids)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const res = await fetch('/api/admin/newsletter/subscribers', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: deleting.map((row) => row.id) }),
      })
      if (!res.ok) throw new Error()
      setSuccess(
        deleting.length === 1 ? 'Subscriber deleted.' : `${people(deleting.length)} deleted.`,
      )
      setSelected(new Set())
      router.refresh()
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  const leaving = tab === 'unsubscribed'

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Gallery"
        title="Subscribers"
        description="People who asked for news of new exhibitions and artists."
        actions={
          <a href="/api/admin/newsletter/subscribers/export" className={styles.export}>
            <DownloadSimple size={16} weight="light" aria-hidden />
            Export CSV
          </a>
        }
      />

      {success && (
        <FeedbackBar tone="success" onDismiss={() => setSuccess('')}>
          {success}
        </FeedbackBar>
      )}
      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      <div className={styles.counts}>
        <StatCard label="Subscribed" value={counts.subscribed} />
        <StatCard label="Waiting to confirm" value={counts.pending} hint="Deleted after 7 days" />
        <StatCard label="Unsubscribed" value={counts.unsubscribed} hint="In the last 30 days" />
      </div>

      <ListPanel
        label="Subscribers"
        toolbar={
          <div className={styles.filters}>
            <SegmentedControl
              label="Status"
              options={TABS}
              value={tab}
              onChange={(next) => router.replace(hrefFor(next, search), { scroll: false })}
            />
            <SearchField
              value={typed}
              onChange={setTyped}
              placeholder="Search by email"
              label="Search by email"
            />
          </div>
        }
        count={
          tab === 'subscribed' ? people(total) : `${total} ${total === 1 ? 'person' : 'people'}`
        }
      >
        {chosen.length > 0 && (
          <div role="region" aria-label="Selection" className={styles.selection}>
            <span className={styles.selected}>{chosen.length} selected</span>
            <Button
              variant="bare"
              font="dashboard"
              className={styles.delete}
              onClick={() => setDeleting(chosen)}
            >
              <Trash size={15} weight="light" aria-hidden />
              Delete…
            </Button>
            <Button
              variant="bare"
              font="dashboard"
              className={styles.clear}
              label="Clear"
              onClick={() => setSelected(new Set())}
            />
          </div>
        )}

        {rows.length === 0 ? (
          <EmptyState
            {...(search
              ? { title: 'Nobody found', text: 'No address in this list matches.' }
              : EMPTY[tab])}
          />
        ) : (
          <DataTable className={styles.table}>
            <thead>
              <tr>
                <th className={styles.checkHead}>
                  <span className="sr-only">Select</span>
                </th>
                <th>Email</th>
                <th>Status</th>
                <th>{leaving ? 'Unsubscribed on' : tab === 'pending' ? 'Asked on' : 'Since'}</th>
                <th>{leaving ? 'From' : 'Source'}</th>
                <th>{leaving ? 'How' : 'Last sent'}</th>
                <th className={styles.actionsHead}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const on = selected.has(row.id)
                const second = leaving ? row.from : row.source
                const third = leaving ? row.how : row.lastSent
                return (
                  <tr key={row.id} className={c(styles.row, on && styles.rowSelected)}>
                    <td className={styles.cellCheck}>
                      <AdminCheckbox
                        id={`subscriber-${row.id}`}
                        label={`Select ${row.email}`}
                        hideLabel
                        checked={on}
                        onChange={(next) => select(row.id, next)}
                      />
                    </td>
                    <td className={styles.cellEmail}>{row.email}</td>
                    <td className={styles.cellStatus}>
                      <StatusPill {...PILLS[tab]} />
                    </td>
                    <td className={styles.cellMeta}>{row.since}</td>
                    <td className={c(styles.cellMeta, styles.cellExtra)}>{second ?? '—'}</td>
                    <td className={c(styles.cellMeta, styles.cellExtra)}>{third ?? '—'}</td>
                    <td className={styles.cellAction}>
                      <RowMenu
                        label={`Actions for ${row.email}`}
                        groups={[
                          {
                            items: [
                              {
                                id: 'delete',
                                label: 'Delete…',
                                tone: 'danger',
                                onSelect: () => setDeleting([row]),
                              },
                            ],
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

        {pages > 1 && (
          <nav aria-label="Pages" className={styles.pager}>
            {page > 1 ? (
              <Link href={hrefFor(tab, search, page - 1)} className={styles.pagerLink}>
                ← Newer
              </Link>
            ) : (
              <span />
            )}
            <span className={styles.pagerStatus}>
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={hrefFor(tab, search, page + 1)} className={styles.pagerLink}>
                Older →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </ListPanel>

      {deleting && (
        <AdminConfirmModal
          title={`Delete ${people(deleting.length)}?`}
          message={
            deleting.length === 1
              ? `${deleting[0].email} is removed from the list at once and gets no email about it. This can't be undone.`
              : "They're removed from the list at once and get no email about it. This can't be undone."
          }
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
