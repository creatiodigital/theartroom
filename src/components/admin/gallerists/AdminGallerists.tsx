'use client'

import { Fragment, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CaretDown,
  CaretRight,
  CaretUp,
  DownloadSimple,
  Percent,
  Plus,
} from '@phosphor-icons/react'
import c from 'classnames'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { initialsOf } from '@/components/admin/ui/initials'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { RowMenu, type RowMenuGroup } from '@/components/admin/ui/RowMenu'
import { SearchField } from '@/components/admin/ui/SearchField'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { StatCard } from '@/components/admin/ui/StatCard'
import { Button } from '@/components/ui/Button'
import { formatTotals } from '@/lib/artistSales/salesView'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import type { CutArtist, CutGroup, CutPanelData } from '@/lib/galleristCut/panel'
import { cutsToCsv, sinceLine, type CutTotals } from '@/lib/galleristCut/panelView'
import { soldLabel, soldNumber } from '@/lib/galleristCut/soldCount'
import { ago, shortDay } from '@/lib/gallerists/stageLine'
import type { GalleristStatus } from '@/lib/gallerists/team'

import { AssignArtistsModal } from './AssignArtistsModal'
import {
  ChangeCutModal,
  CutButton,
  CutEditActions,
  CutExample,
  CutHistoryModal,
  CutInput,
  useCutEditor,
} from './CutEditing'
import styles from './Cuts.module.scss'
import { CutSwitch } from './CutSwitch'
import { DeactivateGalleristModal } from './DeactivateGalleristModal'
import { galleristAction, viewAs, type GalleristAction } from './galleristsApi'
import list from './Gallerists.module.scss'
import { InviteGalleristModal } from './InviteGalleristModal'
import { ReassignModal, type ReassignTarget } from './ReassignModal'

type StatusFilter = GalleristStatus | 'all'
type CutFilter = 'all' | 'without'
type Gallerist = CutGroup['gallerist']

const STATUSES: { id: StatusFilter; label: string }[] = [
  { id: 'active', label: 'Active' },
  { id: 'invited', label: 'Invited' },
  { id: 'deactivated', label: 'Deactivated' },
  { id: 'all', label: 'All' },
]

const CONFIRMS: Partial<
  Record<GalleristAction, { title: (n: string) => string; text: string; label: string }>
> = {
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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const money = (list: CutTotals['commission']) => formatTotals(list)

const YOU: ReassignTarget = { id: null, name: 'The Art Room (you)' }

/** "Online now · 2 exhibitions in progress", "Last active 2 hours ago", "Invite sent 29 Nov". */
function statusLine(group: CutGroup): string {
  const g = group.gallerist
  if (group.former) return 'No longer a gallerist. Past cuts stay on their sales.'
  if (g.status === 'deactivated') {
    return group.artists.length
      ? 'No artists now. Past cuts stay on their sales.'
      : 'No artists now.'
  }
  if (g.status === 'invited') return `Invite sent ${g.statusAt ? shortDay(g.statusAt) : ''}`.trim()
  const presence = g.online
    ? 'Online now'
    : g.lastSeenAt
      ? `Last active ${ago(g.lastSeenAt)}`
      : 'Not signed in yet'
  const progress = g.inProgress.total
    ? ` · ${plural(g.inProgress.total, 'exhibition', 'exhibitions')} in progress`
    : ''
  return presence + progress
}

/** "· 4 artists", "· no artists yet", "· deactivated 3 Nov". */
function nameSuffix(group: CutGroup): string {
  const g = group.gallerist
  if (group.former) return 'former gallerist'
  if (g.status === 'deactivated')
    return `deactivated ${g.statusAt ? shortDay(g.statusAt) : ''}`.trim()
  const current = group.artists.filter((a) => a.current).length
  return current ? plural(current, 'artist', 'artists') : 'no artists yet'
}

/**
 * Admin › Team › Gallerists (docs/gallerist-cut GC2, admin-cuts.dc.html; docs/gallerists G6): every
 * gallerist with the artists they manage and each artist's cut of the gallery commission, on prints
 * and on originals (docs/unique-sales UQ2), in one table grouped by gallerist, with the year's money
 * from the sales' stored cuts. The cut is edited in place (the live example, then a confirm with the
 * money). The group's ⋮ keeps the gallerist menu (Open, Impersonate, Move artists…, audit log,
 * Deactivate…; invites; Reactivate…).
 */
export function AdminGallerists({
  canSetOriginals,
  panel,
  targets,
}: {
  /** The super admin: the originals cuts are theirs to set; another admin reads them. */
  canSetOriginals: boolean
  panel: CutPanelData
  /** Gallerists who can take artists ("Move to"). */
  targets: ReassignTarget[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [cutFilter, setCutFilter] = useState<CutFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () =>
      new Set(
        panel.groups
          .filter((g) => g.former || g.gallerist.status === 'deactivated')
          .map((g) => g.gallerist.id),
      ),
  )
  const [inviting, setInviting] = useState(false)
  const [assigning, setAssigning] = useState<Gallerist | null>(null)
  const [deactivating, setDeactivating] = useState<
    (Gallerist & { unpaid: CutGroup['unpaid'] }) | null
  >(null)
  const [confirming, setConfirming] = useState<{
    gallerist: Gallerist
    action: GalleristAction
  } | null>(null)
  const [reassign, setReassign] = useState<{
    artists: { id: string; name: string }[]
    from: Gallerist
    to?: ReassignTarget
  } | null>(null)
  const [history, setHistory] = useState<CutArtist | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const editor = useCutEditor((text) => {
    setError('')
    setMessage(text)
  })

  const done = (text: string) => {
    setInviting(false)
    setAssigning(null)
    setDeactivating(null)
    setConfirming(null)
    setReassign(null)
    setBusy(false)
    setError('')
    setMessage(text)
    router.refresh()
  }

  const run = async (gallerist: Gallerist, action: GalleristAction) => {
    setBusy(true)
    const failed = await galleristAction(gallerist.id, action)
    if (failed) {
      setBusy(false)
      setConfirming(null)
      setError(failed)
      return
    }
    done(
      action === 'resend-invite'
        ? `Invite sent again to ${gallerist.name}.`
        : action === 'cancel-invite'
          ? `The invite to ${gallerist.name} is canceled.`
          : `${gallerist.name} is active again.`,
    )
  }

  const impersonate = async (id: string) => {
    const failed = await viewAs(id, '/gallerist')
    if (failed) setError(failed)
  }

  const withoutCutCount = panel.withoutCut.length
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () =>
      panel.groups.flatMap((group) => {
        if (status !== 'all' && group.gallerist.status !== status) return []
        const nameMatch = !q || group.gallerist.name.toLowerCase().includes(q)
        let artists = group.artists
        if (cutFilter === 'without') artists = artists.filter((a) => a.current && a.pct === null)
        if (!nameMatch) artists = artists.filter((a) => a.name.toLowerCase().includes(q))
        if (cutFilter === 'without' && artists.length === 0) return []
        if (!nameMatch && artists.length === 0) return []
        return [{ ...group, artists }]
      }),
    [panel.groups, status, cutFilter, q],
  )
  // Searching or filtering opens the groups it found.
  const filtering = q !== '' || cutFilter === 'without'
  const isOpen = (id: string) => filtering || !collapsed.has(id)
  const allCollapsed = shown.every((g) => !isOpen(g.gallerist.id))
  const toggleAll = () =>
    setCollapsed(allCollapsed ? new Set() : new Set(panel.groups.map((g) => g.gallerist.id)))
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const editingGroup = editor.editing
    ? panel.groups.find((g) => g.artists.some((a) => a.current && a.id === editor.editing?.id))
    : undefined

  const exportCsv = () => {
    const rows = panel.groups.flatMap((group) =>
      group.artists.map((a) => ({
        gallerist: group.gallerist.name,
        galleristStatus: group.former ? 'former' : group.gallerist.status,
        artist: a.name,
        current: a.current,
        pct: a.pct,
        since: a.since,
        originalsPct: a.originals.pct,
        totals: a.totals,
      })),
    )
    const blob = new Blob([cutsToCsv(panel.year, rows)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `gallerist-cuts-${panel.year}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const galleristMenu = (group: CutGroup): RowMenuGroup[] => {
    const g = group.gallerist
    const href = `/admin/gallerists/${g.id}`
    if (group.former) return []
    if (g.status === 'invited') {
      return [
        {
          items: [
            { id: 'open', label: 'Open', onSelect: () => router.push(href) },
            { id: 'assign', label: 'Assign artists…', onSelect: () => setAssigning(g) },
            { id: 'resend', label: 'Resend invite', onSelect: () => void run(g, 'resend-invite') },
            {
              id: 'cancel',
              label: 'Cancel invite…',
              onSelect: () => setConfirming({ gallerist: g, action: 'cancel-invite' }),
            },
          ],
        },
      ]
    }
    if (g.status === 'deactivated') {
      return [
        {
          items: [
            { id: 'open', label: 'Open', onSelect: () => router.push(href) },
            {
              id: 'reactivate',
              label: 'Reactivate…',
              onSelect: () => setConfirming({ gallerist: g, action: 'reactivate' }),
            },
          ],
        },
      ]
    }
    return [
      {
        items: [
          { id: 'open', label: 'Open', onSelect: () => router.push(href) },
          { id: 'impersonate', label: 'Impersonate', onSelect: () => void impersonate(g.id) },
          { id: 'assign', label: 'Assign artists…', onSelect: () => setAssigning(g) },
          {
            id: 'move',
            label: 'Move artists…',
            disabled: g.artists === 0,
            onSelect: () => router.push(`${href}#artists`),
          },
          {
            id: 'audit',
            label: 'See activity in audit log',
            onSelect: () => router.push(`/admin/audit-log?who=${g.id}&when=month`),
          },
        ],
      },
      {
        items: [
          {
            id: 'deactivate',
            label: 'Deactivate gallerist…',
            tone: 'danger',
            onSelect: () => setDeactivating({ ...g, unpaid: group.unpaid }),
          },
        ],
      },
    ]
  }

  const artistMenu = (group: CutGroup, artist: CutArtist): RowMenuGroup[] => {
    const g = group.gallerist
    const showHistory = () => setHistory(artist)
    // There is no admin page per artist: their studio, as on the gallerist's page.
    const openArtist = async () => {
      const failed = await viewAs(artist.id, '/dashboard')
      if (failed) setError(failed)
    }
    if (!artist.current) {
      return [
        {
          items: [
            { id: 'history', label: 'Cut history', onSelect: showHistory },
            { id: 'impersonate', label: 'Impersonate', onSelect: () => void openArtist() },
          ],
        },
      ]
    }
    const others = targets.filter((t) => t.id !== g.id)
    return [
      {
        items: [
          ...(g.cutEnabled
            ? [{ id: 'edit', label: 'Edit prints cut', onSelect: () => editor.start(artist) }]
            : []),
          ...(g.cutEnabled && canSetOriginals
            ? [
                {
                  id: 'edit-originals',
                  label: 'Edit originals cut',
                  onSelect: () => editor.start(artist, 'originals'),
                },
              ]
            : []),
          { id: 'history', label: 'Cut history', onSelect: showHistory },
          { id: 'impersonate', label: 'Impersonate', onSelect: () => void openArtist() },
          ...(others.length
            ? [
                {
                  id: 'move',
                  label: 'Move to another gallerist…',
                  onSelect: () => setReassign({ artists: [artist], from: g }),
                },
              ]
            : []),
          {
            id: 'remove',
            label: `Remove from ${g.firstName}…`,
            onSelect: () => setReassign({ artists: [artist], from: g, to: YOU }),
          },
        ],
      },
    ]
  }

  const amounts = (totals: CutTotals, noCut = false) => (
    <>
      <td className={styles.num}>{soldNumber(totals)}</td>
      <td className={styles.num}>{money(totals.commission)}</td>
      <td className={c(styles.num, styles.strong)}>
        {noCut && totals.prints + totals.originals === 0 ? '—' : money(totals.got)}
      </td>
      <td className={styles.num}>{money(totals.kept)}</td>
    </>
  )

  const artistRow = (group: CutGroup, artist: CutArtist) => {
    const editing = artist.current && editor.isEditing(artist.id, 'prints')
    const editingOriginals = artist.current && editor.isEditing(artist.id, 'originals')
    const line = artist.current
      ? sinceLine(artist)
      : artist.nowWith === 'you'
        ? 'now managed by you'
        : `now with ${artist.nowWith}`
    return (
      <Fragment key={artist.id}>
        <tr
          className={c(styles.artistRow, artist.current && artist.pct === null && styles.amberRow)}
        >
          <td>
            <span className={styles.artistName}>
              <span aria-hidden className={styles.smallAvatar}>
                {initialsOf(artist.name)}
              </span>
              <span className={c(list.name, !artist.current && styles.past)}>{artist.name}</span>
            </span>
          </td>
          <td>
            {editing ? (
              <CutInput editor={editor} />
            ) : artist.current ? (
              <CutButton
                artist={artist}
                off={!group.gallerist.cutEnabled}
                onEdit={() => editor.start(artist)}
              />
            ) : (
              <span className={list.sub}>—</span>
            )}
          </td>
          <td>
            {editing ? (
              <CutEditActions editor={editor} />
            ) : line ? (
              <Button
                variant="bare"
                font="dashboard"
                className={styles.sinceLine}
                aria-label={`${line}. ${artist.name}’s cut history`}
                onClick={() => setHistory(artist)}
              >
                {line}
              </Button>
            ) : null}
          </td>
          <td>
            {editingOriginals ? (
              <span className={styles.editInline}>
                <CutInput editor={editor} />
                <CutEditActions editor={editor} />
              </span>
            ) : artist.current ? (
              <CutButton
                artist={artist}
                kind="originals"
                off={!group.gallerist.cutEnabled}
                canEdit={canSetOriginals}
                onEdit={() => editor.start(artist, 'originals')}
              />
            ) : (
              <span className={list.sub}>—</span>
            )}
          </td>
          {amounts(artist.totals, artist.current && artist.pct === null)}
          <td className={list.actionCell}>
            <RowMenu
              label={`Actions for ${artist.name}`}
              width={240}
              groups={artistMenu(group, artist)}
            />
          </td>
        </tr>
        {(editing || editingOriginals) && (
          <tr className={styles.exampleRow}>
            <td colSpan={9}>
              <CutExample
                editor={editor}
                gallerist={{ name: group.gallerist.name, firstName: group.gallerist.firstName }}
                rates={panel.rates}
              />
            </td>
          </tr>
        )}
      </Fragment>
    )
  }

  const groupRows = (group: CutGroup) => {
    const g = group.gallerist
    const open = isOpen(g.id)
    const canOpen = group.artists.length > 0
    const bodyId = `cuts-${g.id}`
    const invitedEmpty = g.status === 'invited' && group.artists.length === 0
    const menu = galleristMenu(group)
    return (
      <tbody key={g.id} id={bodyId}>
        <tr
          className={c(
            styles.groupRow,
            (g.status === 'deactivated' || group.former) && styles.muted,
          )}
        >
          <td colSpan={4}>
            <div className={styles.groupHead}>
              {canOpen ? (
                <Button
                  variant="bare"
                  font="dashboard"
                  className={styles.chevron}
                  aria-expanded={open}
                  aria-label={`${open ? 'Hide' : 'Show'} ${g.name}’s artists`}
                  onClick={() => toggle(g.id)}
                >
                  {open ? (
                    <CaretDown size={16} weight="light" aria-hidden />
                  ) : (
                    <CaretRight size={16} weight="light" aria-hidden />
                  )}
                </Button>
              ) : (
                <span className={styles.chevronSpace} aria-hidden />
              )}
              <span className={styles.avatarWrap} aria-hidden>
                <span className={c(list.avatar, styles.groupAvatar)}>{initialsOf(g.name)}</span>
                {g.status === 'active' && (
                  <span className={c(styles.dot, g.online && styles.dotOnline)} />
                )}
              </span>
              <span className={list.who}>
                <span className={styles.groupTitle}>
                  {group.former ? (
                    <span className={list.name}>{g.name}</span>
                  ) : (
                    <Link href={`/admin/gallerists/${g.id}`} className={list.name}>
                      {g.name}
                    </Link>
                  )}
                  <span className={styles.suffix}>· {nameSuffix(group)}</span>
                  {group.withoutCut > 0 && (
                    <span className={styles.withoutTag}>
                      {group.withoutCut} without a prints cut
                    </span>
                  )}
                </span>
                <span className={list.sub}>{statusLine(group)}</span>
              </span>
              {(g.status === 'active' || g.status === 'invited') && (
                <CutSwitch gallerist={g} onDone={done} onError={setError} />
              )}
            </div>
          </td>
          {invitedEmpty ? (
            <td colSpan={4} className={styles.assignCell}>
              <Button
                variant="secondary"
                font="dashboard"
                iconLeft={<Plus size={16} weight="light" aria-hidden />}
                label="Assign artists…"
                onClick={() => setAssigning(g)}
              />
            </td>
          ) : (
            <>
              <td className={c(styles.num, styles.strong)}>{soldNumber(group.totals)}</td>
              <td className={c(styles.num, styles.strong)}>{money(group.totals.commission)}</td>
              <td className={c(styles.num, styles.strong)}>{money(group.totals.got)}</td>
              <td className={c(styles.num, styles.strong)}>{money(group.totals.kept)}</td>
            </>
          )}
          <td className={list.actionCell}>
            {menu.length > 0 && (
              <RowMenu label={`Actions for ${g.name}`} width={230} groups={menu} />
            )}
          </td>
        </tr>
        {open && group.artists.map((artist) => artistRow(group, artist))}
      </tbody>
    )
  }

  const year = panel.year
  const withoutNames = panel.withoutCut.map((w) => `${w.artist} (${w.gallerist})`).join(', ')

  return (
    <div className={list.page}>
      <AdminPageHeader
        eyebrow="Team"
        title="Gallerists"
        description="Who manages which artists, and each artist’s cut of the gallery commission, on prints and on originals."
        actions={
          <>
            <Button
              variant="secondary"
              font="dashboard"
              iconLeft={<DownloadSimple size={16} weight="light" aria-hidden />}
              label="Export CSV"
              disabled={panel.groups.length === 0}
              onClick={exportCsv}
            />
            <Button
              variant="primary"
              font="dashboard"
              iconLeft={<Plus size={16} weight="light" aria-hidden />}
              label="Invite gallerist"
              onClick={() => setInviting(true)}
            />
          </>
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

      {panel.groups.length === 0 ? (
        <ListPanel label="Gallerists">
          <EmptyState
            title="No gallerists yet"
            text="Invite one, then assign them artists and set each artist’s cut here."
            action={
              <Button
                variant="primary"
                font="dashboard"
                iconLeft={<Plus size={16} weight="light" aria-hidden />}
                label="Invite gallerist"
                onClick={() => setInviting(true)}
              />
            }
          />
        </ListPanel>
      ) : (
        <>
          <div className={styles.cards}>
            <StatCard
              size="money"
              label={`Commission on gallerists’ artists, ${year}`}
              value={money(panel.totals.commission)}
              hint={soldLabel(panel.totals)}
            />
            <StatCard
              size="money"
              label="Gallerists got"
              value={money(panel.totals.got)}
              hint="Their cuts of that commission"
            />
            <StatCard
              size="money"
              label="You kept"
              value={money(panel.totals.kept)}
              hint="Commission minus their cuts"
            />
            <StatCard
              label="Artists without a prints cut"
              tone={withoutCutCount > 0 ? 'amber' : 'plain'}
              value={withoutCutCount}
              hint={
                withoutCutCount > 0
                  ? `${withoutNames}. Sales earn no cut until you set one.`
                  : 'Every artist whose gallerist gets a cut has one.'
              }
            />
          </div>

          <p className={styles.rates}>
            <Percent size={16} weight="light" aria-hidden />
            <span>
              Each cut is a share of the <strong>gallery commission</strong> on that artist’s sales,
              one for prints and one for originals. The commission is now{' '}
              <strong>{formatCutPct(panel.rates.openPct)}</strong> on open and{' '}
              <strong>{formatCutPct(panel.rates.limitedPct)}</strong> on limited editions, on top of
              the artist’s price.{' '}
              {panel.rates.originalsPct === null ? (
                'On originals it isn’t set yet.'
              ) : (
                <>
                  On originals it is <strong>{formatCutPct(panel.rates.originalsPct)}</strong>,
                  taken out of the piece’s price.
                </>
              )}{' '}
              <Link href="/admin/pricing" className={styles.ratesLink}>
                Sales › Pricing
              </Link>
            </span>
          </p>

          <ListPanel
            label="Gallerists and their artists"
            toolbar={
              <div className={styles.toolbar}>
                <div className={styles.search}>
                  <SearchField
                    label="Search gallerists or artists"
                    placeholder="Search gallerists or artists"
                    value={query}
                    onChange={setQuery}
                  />
                </div>
                <SegmentedControl
                  label="Cut"
                  options={[
                    { id: 'all', label: 'All' },
                    { id: 'without', label: `Without a prints cut (${withoutCutCount})` },
                  ]}
                  value={cutFilter}
                  onChange={(id) => setCutFilter(id as CutFilter)}
                />
                <SegmentedControl
                  label="Status"
                  options={STATUSES}
                  value={status}
                  onChange={(id) => setStatus(id as StatusFilter)}
                />
                <AdminSelect
                  label="Year"
                  hideLabel
                  value={String(year)}
                  onChange={(value) => router.push(`/admin/gallerists?year=${value}`)}
                >
                  {panel.years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </AdminSelect>
                <span className={styles.toolbarEnd}>
                  <Button
                    variant="secondary"
                    font="dashboard"
                    iconLeft={
                      allCollapsed ? (
                        <CaretDown size={16} weight="light" aria-hidden />
                      ) : (
                        <CaretUp size={16} weight="light" aria-hidden />
                      )
                    }
                    label={allCollapsed ? 'Expand all' : 'Collapse all'}
                    disabled={filtering || shown.length === 0}
                    onClick={toggleAll}
                  />
                </span>
              </div>
            }
          >
            {shown.length === 0 ? (
              <EmptyState
                title={
                  cutFilter === 'without' && !q
                    ? 'Every artist whose gallerist gets a cut has one.'
                    : 'Nothing matches.'
                }
              />
            ) : (
              <DataTable className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Artist</th>
                    <th scope="col">Prints cut</th>
                    <th scope="col">
                      <span className="sr-only">Prints cut since</span>
                    </th>
                    <th scope="col">Originals cut</th>
                    <th scope="col" className={styles.num}>
                      Prints {year}
                    </th>
                    <th scope="col" className={styles.num}>
                      Commission {year}
                    </th>
                    <th scope="col" className={styles.num}>
                      Gallerist got
                    </th>
                    <th scope="col" className={styles.num}>
                      You kept
                    </th>
                    <th scope="col" className={list.actionCell}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                {shown.map(groupRows)}
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={4}>
                      All gallerists, {year}
                    </th>
                    <td className={styles.num}>{soldNumber(panel.totals)}</td>
                    <td className={styles.num}>{money(panel.totals.commission)}</td>
                    <td className={styles.num}>{money(panel.totals.got)}</td>
                    <td className={styles.num}>{money(panel.totals.kept)}</td>
                    <td />
                  </tr>
                </tfoot>
              </DataTable>
            )}
          </ListPanel>

          <div className={styles.below}>
            <span>
              {plural(panel.adminManaged, 'artist is', 'artists are')} managed by you, with no
              gallerist and no cut.{' '}
              <Link href="/admin/users?type=artists" className={styles.ratesLink}>
                See them in Users
              </Link>
            </span>
            <span>
              Amounts: prints whose order was Done in {year}, and originals whose artist can be
              paid. Each sale keeps the cut it was paid with.
            </span>
          </div>
        </>
      )}

      {editingGroup && (
        <ChangeCutModal
          editor={editor}
          gallerist={{
            name: editingGroup.gallerist.name,
            firstName: editingGroup.gallerist.firstName,
          }}
          rates={panel.rates}
        />
      )}
      {history && <CutHistoryModal artist={history} onClose={() => setHistory(null)} />}
      {inviting && <InviteGalleristModal onDone={done} onClose={() => setInviting(false)} />}
      {assigning && (
        <AssignArtistsModal
          gallerist={assigning}
          onDone={done}
          onClose={() => setAssigning(null)}
        />
      )}
      {reassign && (
        <ReassignModal
          artists={reassign.artists}
          from={reassign.from.name}
          to={reassign.to}
          targets={targets.filter((t) => t.id !== reassign.from.id)}
          onDone={done}
          onClose={() => setReassign(null)}
        />
      )}
      {deactivating && (
        <DeactivateGalleristModal
          gallerist={deactivating}
          artistNames={deactivating.artistNames}
          unpaid={deactivating.unpaid}
          onDone={done}
          onClose={() => setDeactivating(null)}
        />
      )}
      {confirming && CONFIRMS[confirming.action] && (
        <AdminConfirmModal
          icon={null}
          title={CONFIRMS[confirming.action]!.title(confirming.gallerist.name)}
          message={<p>{CONFIRMS[confirming.action]!.text}</p>}
          confirmLabel={CONFIRMS[confirming.action]!.label}
          busyLabel="Saving…"
          busy={busy}
          onConfirm={() => void run(confirming.gallerist, confirming.action)}
          onCancel={() => setConfirming(null)}
        />
      )}
    </div>
  )
}
