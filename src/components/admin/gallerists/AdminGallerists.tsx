'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { initialsOf } from '@/components/admin/ui/initials'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { RowMenu, type RowMenuGroup } from '@/components/admin/ui/RowMenu'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { Button } from '@/components/ui/Button'
import { ago, shortDay } from '@/lib/gallerists/stageLine'
import type { GalleristRow, GalleristStatus } from '@/lib/gallerists/team'

import { DeactivateGalleristModal } from './DeactivateGalleristModal'
import { galleristAction, viewAs, type GalleristAction } from './galleristsApi'
import styles from './Gallerists.module.scss'
import { InviteGalleristModal } from './InviteGalleristModal'

type Filter = GalleristStatus | 'all'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'active', label: 'Active' },
  { id: 'invited', label: 'Invited' },
  { id: 'deactivated', label: 'Deactivated' },
  { id: 'all', label: 'All' },
]

/** "1 submitted · 1 in production" under the count. */
const progressLine = (p: GalleristRow['inProgress']) =>
  [
    p.submitted && `${p.submitted} submitted`,
    p.inProduction && `${p.inProduction} in production`,
    p.ready && `${p.ready} ready`,
  ]
    .filter(Boolean)
    .join(' · ')

const clock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))

const CONFIRMS: Partial<Record<GalleristAction, { title: (n: string) => string; text: string; label: string }>> = {
  'cancel-invite': {
    title: (name) => `Cancel the invite to ${name}?`,
    text: 'The link in the email stops working, and any artist you assigned comes back to you. The account stays; nothing is deleted.',
    label: 'Cancel invite',
  },
  reactivate: {
    title: (name) => `Reactivate ${name}?`,
    text: 'They get their gallerist access back, with no artists: you assign them again. Recorded in the audit log.',
    label: 'Reactivate',
  },
}

/**
 * Admin › Team › Gallerists (docs/gallerists G6, admin-gallerists.dc.html): who they are, how many
 * artists, exhibitions in progress, presence; Invite gallerist; the row ⋮ (Open, Impersonate, Move
 * artists…, the audit log, Deactivate…; Resend / Cancel invite; Reactivate…).
 */
export function AdminGallerists({
  rows,
  onlineCount,
}: {
  rows: GalleristRow[]
  onlineCount: number
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<Filter>('active')
  const [inviting, setInviting] = useState(false)
  const [deactivating, setDeactivating] = useState<GalleristRow | null>(null)
  const [confirming, setConfirming] = useState<{ row: GalleristRow; action: GalleristAction } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const shown = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)),
    [rows, filter],
  )

  const done = (text: string) => {
    setInviting(false)
    setDeactivating(null)
    setConfirming(null)
    setBusy(false)
    setError('')
    setMessage(text)
    router.refresh()
  }

  const run = async (row: GalleristRow, action: GalleristAction) => {
    setBusy(true)
    const failed = await galleristAction(row.id, action)
    if (failed) {
      setBusy(false)
      setConfirming(null)
      setError(failed)
      return
    }
    done(
      action === 'resend-invite'
        ? `Invite sent again to ${row.name}.`
        : action === 'cancel-invite'
          ? `The invite to ${row.name} is canceled.`
          : `${row.name} is active again.`,
    )
  }

  const impersonate = async (row: GalleristRow) => {
    const failed = await viewAs(row.id, '/gallerist')
    if (failed) setError(failed)
  }

  const count = `${shown.length} ${shown.length === 1 ? 'gallerist' : 'gallerists'}${
    filter === 'active' || filter === 'all' ? ` · ${onlineCount} online` : ''
  }`

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Team"
        title="Gallerists"
        description="Trusted people who bring their own artists. You keep the last word."
        actions={
          <Button
            variant="primary"
            font="dashboard"
            iconLeft={<Plus size={16} weight="light" aria-hidden />}
            label="Invite gallerist"
            onClick={() => setInviting(true)}
          />
        }
      />

      {message && (
        <FeedbackBar tone="success" onDismiss={() => setMessage('')}>
          {message}
        </FeedbackBar>
      )}
      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError('')}>
          {error}
        </FeedbackBar>
      )}

      <ListPanel
        label="Gallerists"
        toolbar={
          <div className={styles.filters}>
            <SegmentedControl
              label="Status"
              options={FILTERS}
              value={filter}
              onChange={(id) => setFilter(id as Filter)}
            />
          </div>
        }
        count={count}
      >
        {shown.length === 0 ? (
          <EmptyState
            title={
              rows.length === 0
                ? 'No gallerists yet. Invite the first one.'
                : 'No gallerists with this status.'
            }
          />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th scope="col">Gallerist</th>
                <th scope="col">Artists</th>
                <th scope="col">Exhibitions in progress</th>
                <th scope="col">Last active</th>
                <th scope="col" className={styles.actionCell}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const href = `/admin/gallerists/${row.id}`
                const groups: RowMenuGroup[] =
                  row.status === 'invited'
                    ? [
                        {
                          items: [
                            { id: 'open', label: 'Open', onSelect: () => router.push(href) },
                            {
                              id: 'resend',
                              label: 'Resend invite',
                              onSelect: () => void run(row, 'resend-invite'),
                            },
                            {
                              id: 'cancel',
                              label: 'Cancel invite…',
                              onSelect: () => setConfirming({ row, action: 'cancel-invite' }),
                            },
                          ],
                        },
                      ]
                    : row.status === 'deactivated'
                      ? [
                          {
                            items: [
                              { id: 'open', label: 'Open', onSelect: () => router.push(href) },
                              {
                                id: 'reactivate',
                                label: 'Reactivate…',
                                onSelect: () => setConfirming({ row, action: 'reactivate' }),
                              },
                            ],
                          },
                        ]
                      : [
                          {
                            items: [
                              { id: 'open', label: 'Open', onSelect: () => router.push(href) },
                              {
                                id: 'impersonate',
                                label: 'Impersonate',
                                onSelect: () => void impersonate(row),
                              },
                              {
                                id: 'move',
                                label: 'Move artists…',
                                disabled: row.artists === 0,
                                onSelect: () => router.push(`${href}#artists`),
                              },
                              {
                                id: 'audit',
                                label: 'See activity in audit log',
                                onSelect: () =>
                                  router.push(`/admin/audit-log?who=${row.id}&when=month`),
                              },
                            ],
                          },
                          {
                            items: [
                              {
                                id: 'deactivate',
                                label: 'Deactivate gallerist…',
                                tone: 'danger',
                                onSelect: () => setDeactivating(row),
                              },
                            ],
                          },
                        ]
                return (
                  <tr key={row.id}>
                    <td>
                      <div className={styles.person}>
                        <span aria-hidden className={styles.avatar}>
                          {initialsOf(row.name)}
                        </span>
                        <span className={styles.who}>
                          <Link href={href} className={styles.name}>
                            {row.name}
                          </Link>
                          <span className={styles.sub}>{row.email ?? '—'}</span>
                        </span>
                      </div>
                    </td>
                    <td className={styles.number}>{row.artists}</td>
                    <td>
                      <span className={styles.who}>
                        <span className={styles.number}>{row.inProgress.total}</span>
                        {progressLine(row.inProgress) && (
                          <span className={styles.sub}>{progressLine(row.inProgress)}</span>
                        )}
                      </span>
                    </td>
                    <td>
                      {row.status === 'invited' ? (
                        <span className={styles.inline}>
                          <span className={styles.sub}>
                            Invite sent {row.statusAt ? shortDay(row.statusAt) : ''}
                          </span>
                          <Button
                            variant="bare"
                            font="dashboard"
                            className={styles.textLink}
                            disabled={busy}
                            onClick={() => void run(row, 'resend-invite')}
                          >
                            Resend invite
                          </Button>
                        </span>
                      ) : row.status === 'deactivated' ? (
                        <span className={styles.sub}>
                          Deactivated {row.statusAt ? shortDay(row.statusAt) : ''}
                        </span>
                      ) : row.online ? (
                        <span className={styles.who}>
                          <span className={styles.online}>Online now</span>
                          {row.editing && (
                            <span className={styles.inline}>
                              <span className={styles.sub}>Editing {row.editing.label}</span>
                              {row.editing.href && (
                                <Link href={row.editing.href} className={styles.textLink}>
                                  Open
                                </Link>
                              )}
                            </span>
                          )}
                        </span>
                      ) : row.lastSeenAt ? (
                        <span className={styles.who}>
                          <span>
                            {shortDay(row.lastSeenAt)}, {clock(row.lastSeenAt)}
                          </span>
                          <span className={styles.sub}>{ago(row.lastSeenAt)}</span>
                        </span>
                      ) : (
                        <span className={styles.sub}>Not yet</span>
                      )}
                    </td>
                    <td className={styles.actionCell}>
                      <RowMenu label={`Actions for ${row.name}`} width={230} groups={groups} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </DataTable>
        )}
      </ListPanel>

      {inviting && <InviteGalleristModal onDone={done} onClose={() => setInviting(false)} />}

      {deactivating && (
        <DeactivateGalleristModal
          gallerist={deactivating}
          artistNames={deactivating.artistNames}
          onDone={done}
          onClose={() => setDeactivating(null)}
        />
      )}

      {confirming && CONFIRMS[confirming.action] && (
        <AdminConfirmModal
          icon={null}
          title={CONFIRMS[confirming.action]!.title(confirming.row.name)}
          message={<p>{CONFIRMS[confirming.action]!.text}</p>}
          confirmLabel={CONFIRMS[confirming.action]!.label}
          busyLabel="Saving…"
          busy={busy}
          onConfirm={() => void run(confirming.row, confirming.action)}
          onCancel={() => setConfirming(null)}
        />
      )}
    </div>
  )
}
