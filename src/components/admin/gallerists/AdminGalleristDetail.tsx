'use client'

import { Fragment, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, UserSwitch } from '@phosphor-icons/react'

import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Panel, PanelLink } from '@/components/admin/ui/Panel'
import { RowMenu } from '@/components/admin/ui/RowMenu'
import { StageChip } from '@/components/admin/ui/StageChip'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { formatTotals } from '@/lib/artistSales/salesView'
import type { CutKind } from '@/lib/galleristCut/cutMath'
import type { CutGroup } from '@/lib/galleristCut/panel'
import { ago, shortDay } from '@/lib/gallerists/stageLine'
import type { GalleristDetail } from '@/lib/gallerists/team'

import { AssignArtistsModal } from './AssignArtistsModal'
import {
  ChangeCutModal,
  CutButton,
  CutEditActions,
  CutExample,
  CutHistoryModal,
  CutInput,
  useCutEditor,
  type CutRates,
} from './CutEditing'
import cutStyles from './Cuts.module.scss'
import { CutSwitch } from './CutSwitch'
import { DeactivateGalleristModal } from './DeactivateGalleristModal'
import { galleristAction, viewAs, type GalleristAction } from './galleristsApi'
import styles from './Gallerists.module.scss'
import { ReassignModal, type ReassignTarget } from './ReassignModal'

const clock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))

const longDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso),
  )

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

type Reassign = { artists: { id: string; name: string }[]; to?: ReassignTarget }

/**
 * One gallerist (docs/gallerists G6, admin-gallerist-detail.dc.html): presence, her artists (select
 * some to move or remove; Assign artists…), their exhibitions with stages, recent activity, and
 * Deactivate (or Resend / Cancel invite, Reactivate). Each artist's cuts, on prints and on originals
 * (docs/unique-sales UQ2), and what the gallerist got from them this year (docs/gallerist-cut GC2,
 * admin-cut-states §5), edited as on the panel.
 */
export function AdminGalleristDetail({
  canSetOriginals,
  detail,
  others,
  cuts,
}: {
  /** The super admin: the originals cuts are theirs to set; another admin reads them. */
  canSetOriginals: boolean
  detail: GalleristDetail
  /** The other gallerists who can take artists ("Move to"). */
  others: ReassignTarget[]
  /** This gallerist's row of the cuts panel, this year; the commissions now. */
  cuts: { group: CutGroup | null; year: number; rates: CutRates }
}) {
  const router = useRouter()
  const first = detail.firstName
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [moveTo, setMoveTo] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [reassign, setReassign] = useState<Reassign | null>(null)
  const [deactivating, setDeactivating] = useState(false)
  const [confirming, setConfirming] = useState<GalleristAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [history, setHistory] = useState<CutGroup['artists'][number] | null>(null)
  const editor = useCutEditor((text) => {
    setError('')
    setMessage(text)
  })
  const cutOf = (artistId: string) =>
    cuts.group?.artists.find((a) => a.current && a.id === artistId) ?? null

  const done = (text: string) => {
    setAssigning(false)
    setReassign(null)
    setDeactivating(false)
    setConfirming(null)
    setSelected(new Set())
    setBusy(false)
    setMessage(text)
    router.refresh()
  }

  const run = async (action: GalleristAction) => {
    setBusy(true)
    const failed = await galleristAction(detail.id, action)
    if (failed) {
      setBusy(false)
      setConfirming(null)
      setError(failed)
      return
    }
    done(
      action === 'resend-invite'
        ? `Invite sent again to ${detail.name}.`
        : action === 'cancel-invite'
          ? `The invite to ${detail.name} is canceled.`
          : `${detail.name} is active again.`,
    )
  }

  const impersonate = async (id: string, home: '/gallerist' | '/dashboard') => {
    const failed = await viewAs(id, home)
    if (failed) setError(failed)
  }

  const picked = detail.managedArtists.filter((a) => selected.has(a.id))
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const canTakeArtists = detail.status !== 'deactivated'

  return (
    <div className={styles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Gallerists', href: '/admin/gallerists' }, { label: detail.name }]}
      />
      <AdminPageHeader
        title={detail.name}
        description={
          <span className={styles.headerMeta}>
            {detail.status === 'invited' ? (
              <StatusPill tone="amber" label="Invited" />
            ) : detail.status === 'deactivated' ? (
              <StatusPill tone="gray" label="Deactivated" />
            ) : detail.online ? (
              <span className={styles.online}>Online now</span>
            ) : detail.lastSeenAt ? (
              <span>Last active {ago(detail.lastSeenAt)}</span>
            ) : null}
            {detail.email && <span>{detail.email}</span>}
            {detail.since && detail.status === 'active' && (
              <span>Gallerist since {longDay(detail.since)}</span>
            )}
            {detail.ownArtist && (
              <span>
                Also an artist:{' '}
                {detail.ownArtist.published ? (
                  <Link href={`/artists/${detail.ownArtist.handler}`} className={styles.textLink}>
                    {detail.name} (artist)
                  </Link>
                ) : (
                  `${detail.name} (artist, not published)`
                )}
              </span>
            )}
          </span>
        }
        actions={
          detail.status === 'active' && (
            <Button
              variant="secondary"
              font="dashboard"
              iconLeft={<UserSwitch size={16} weight="light" aria-hidden />}
              label="Impersonate"
              onClick={() => void impersonate(detail.id, '/gallerist')}
            />
          )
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

      <div id="artists">
        <Panel
          title="Artists"
          subtitle={`${plural(detail.managedArtists.length, 'artist', 'artists')} managed by ${first}`}
          action={
            canTakeArtists && (
              <Button
                variant="secondary"
                font="dashboard"
                iconLeft={<Plus size={16} weight="light" aria-hidden />}
                label="Assign artists…"
                onClick={() => setAssigning(true)}
              />
            )
          }
        >
          {picked.length > 0 && (
            <div className={styles.bulk} role="group" aria-label="Selected artists">
              <strong>{picked.length} selected</strong>
              {others.length > 0 && (
                <>
                  <AdminSelect
                    label="Move to"
                    hideLabel
                    value={moveTo}
                    minWidth={180}
                    onChange={setMoveTo}
                  >
                    <option value="">Move to…</option>
                    {others.map((o) => (
                      <option key={o.id ?? 'you'} value={o.id ?? ''}>
                        {o.name}
                      </option>
                    ))}
                  </AdminSelect>
                  <Button
                    variant="secondary"
                    font="dashboard"
                    disabled={!moveTo}
                    label={`Move ${plural(picked.length, 'artist', 'artists')}`}
                    onClick={() =>
                      setReassign({
                        artists: picked,
                        to: others.find((o) => o.id === moveTo),
                      })
                    }
                  />
                </>
              )}
              <Button
                variant="secondary"
                font="dashboard"
                label={`Remove from ${first}`}
                onClick={() =>
                  setReassign({ artists: picked, to: { id: null, name: 'The Art Room (you)' } })
                }
              />
              <Button
                variant="bare"
                font="dashboard"
                className={styles.textLink}
                onClick={() => setSelected(new Set())}
              >
                Clear
              </Button>
            </div>
          )}
          {detail.managedArtists.length === 0 ? (
            <p className={styles.sub}>
              No artists yet.{canTakeArtists ? ' Assign some, or let them add their own.' : ''}
            </p>
          ) : (
            <ul className={styles.rows}>
              {detail.managedArtists.map((artist) => {
                const cut = cutOf(artist.id)
                const editing = editor.editing?.id === artist.id
                const cutField = (kind: CutKind, label: string) =>
                  cut && (
                    <span className={cutStyles.detailCut}>
                      <span className={styles.sub}>{label}</span>
                      {editor.isEditing(artist.id, kind) ? (
                        <span className={cutStyles.editInline}>
                          <CutInput editor={editor} />
                          <CutEditActions editor={editor} />
                        </span>
                      ) : (
                        <CutButton
                          artist={cut}
                          kind={kind}
                          off={!detail.cutEnabled}
                          canEdit={kind === 'prints' || canSetOriginals}
                          onEdit={() => editor.start(cut, kind)}
                        />
                      )}
                    </span>
                  )
                return (
                  <Fragment key={artist.id}>
                    <li className={styles.row}>
                      <span className={styles.grow}>
                        <AdminCheckbox
                          id={`artist-${artist.id}`}
                          label={artist.name}
                          description={`${plural(artist.artworks, 'artwork', 'artworks')} · ${plural(artist.exhibitions, 'exhibition', 'exhibitions')}`}
                          checked={selected.has(artist.id)}
                          onChange={(on) => toggle(artist.id, on)}
                        />
                      </span>
                      {artist.isNew && <StatusPill tone="info" shape="tag" label="New" />}
                      {cutField('prints', 'Prints cut')}
                      {cutField('originals', 'Originals cut')}
                      {cut && (
                        <span className={cutStyles.detailGot}>
                          <span className={styles.sub}>Cut {cuts.year}</span>
                          <strong>
                            {cut.pct === null && cut.totals.prints + cut.totals.originals === 0
                              ? '—'
                              : formatTotals(cut.totals.got)}
                          </strong>
                        </span>
                      )}
                      <Button
                        variant="secondary"
                        font="dashboard"
                        label="Impersonate"
                        onClick={() => void impersonate(artist.id, '/dashboard')}
                      />
                      <RowMenu
                        label={`Actions for ${artist.name}`}
                        width={240}
                        groups={[
                          {
                            items: [
                              ...(cut && detail.cutEnabled
                                ? [
                                    {
                                      id: 'edit-cut',
                                      label: 'Edit prints cut',
                                      onSelect: () => editor.start(cut),
                                    },
                                  ]
                                : []),
                              ...(cut && detail.cutEnabled && canSetOriginals
                                ? [
                                    {
                                      id: 'edit-originals-cut',
                                      label: 'Edit originals cut',
                                      onSelect: () => editor.start(cut, 'originals'),
                                    },
                                  ]
                                : []),
                              ...(cut
                                ? [
                                    {
                                      id: 'cut-history',
                                      label: 'Cut history',
                                      onSelect: () => setHistory(cut),
                                    },
                                  ]
                                : []),
                              ...(others.length > 0
                                ? [
                                    {
                                      id: 'move',
                                      label: 'Move to another gallerist…',
                                      onSelect: () => setReassign({ artists: [artist] }),
                                    },
                                  ]
                                : []),
                              {
                                id: 'remove',
                                label: `Remove from ${first}…`,
                                hint: 'Back to you, any time',
                                onSelect: () =>
                                  setReassign({
                                    artists: [artist],
                                    to: { id: null, name: 'The Art Room (you)' },
                                  }),
                              },
                            ],
                          },
                        ]}
                      />
                    </li>
                    {editing && (
                      <li className={cutStyles.detailExample}>
                        <CutExample
                          editor={editor}
                          gallerist={{ name: detail.name, firstName: first }}
                          rates={cuts.rates}
                        />
                      </li>
                    )}
                  </Fragment>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      {detail.status !== 'deactivated' && (
        <Panel title="Gallerist cut">
          <div className={styles.danger}>
            <span>
              {detail.cutEnabled
                ? `${first} gets a cut of the gallery commission, set per artist above, and sees Sales on their dashboard.`
                : `No cut for ${first}: their dashboard shows nothing about sales.`}{' '}
              Turn it on or off any time; {first} never sees this switch.
            </span>
            <CutSwitch gallerist={detail} onDone={done} onError={setError} />
          </div>
        </Panel>
      )}

      <Panel
        title="Exhibitions"
        subtitle={plural(detail.exhibitions.length, 'exhibition', 'exhibitions')}
      >
        {detail.exhibitions.length === 0 ? (
          <p className={styles.sub}>None yet.</p>
        ) : (
          <ul className={styles.rows}>
            {detail.exhibitions.map((e) => (
              <li key={e.id} className={styles.row}>
                <span className={styles.who + ' ' + styles.grow}>
                  <Link href={`/admin/exhibitions/${e.id}`} className={styles.name}>
                    {e.title}
                  </Link>
                  <span className={styles.sub}>{e.artistName}</span>
                </span>
                <StageChip stage={e.display} />
                <span className={styles.sub}>{e.line}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Recent activity"
        action={
          <PanelLink href={`/admin/audit-log?who=${detail.id}&when=all`}>Full audit log</PanelLink>
        }
      >
        {detail.activity.length === 0 ? (
          <p className={styles.sub}>Nothing yet.</p>
        ) : (
          <ul className={styles.rows}>
            {detail.activity.map((a, i) => (
              <li key={`${a.at}-${i}`} className={styles.row}>
                <span className={styles.when}>
                  {shortDay(a.at)} {clock(a.at)}
                </span>
                <span className={styles.grow}>
                  {a.action}
                  {a.record && <span className={styles.sub}> · {a.record}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {detail.status === 'active' && (
        <Panel title="Deactivate gallerist">
          <div className={styles.danger}>
            <span>
              Ends {first}’s access right away.{' '}
              {detail.managedArtists.length > 0 &&
                `${detail.managedArtists.length === 1 ? 'Their artist comes' : `Their ${detail.managedArtists.length} artists come`} back to you. `}
              Nothing is deleted.
            </span>
            <Button
              variant="danger"
              font="dashboard"
              label={`Deactivate ${first}…`}
              onClick={() => setDeactivating(true)}
            />
          </div>
        </Panel>
      )}
      {detail.status === 'invited' && (
        <Panel title="Invite">
          <div className={styles.danger}>
            <span>
              Invite sent {detail.statusAt ? shortDay(detail.statusAt) : ''}. {first} hasn’t set a
              password yet.
            </span>
            <span className={styles.inline}>
              <Button
                variant="secondary"
                font="dashboard"
                disabled={busy}
                label="Resend invite"
                onClick={() => void run('resend-invite')}
              />
              <Button
                variant="secondary"
                font="dashboard"
                label="Cancel invite…"
                onClick={() => setConfirming('cancel-invite')}
              />
            </span>
          </div>
        </Panel>
      )}
      {detail.status === 'deactivated' && (
        <Panel title="Deactivated">
          <div className={styles.danger}>
            <span>
              Deactivated {detail.statusAt ? shortDay(detail.statusAt) : ''}. Reactivating gives
              {` ${first} `}access back, with no artists.
            </span>
            <Button
              variant="secondary"
              font="dashboard"
              label="Reactivate…"
              onClick={() => setConfirming('reactivate')}
            />
          </div>
        </Panel>
      )}

      <ChangeCutModal
        editor={editor}
        gallerist={{ name: detail.name, firstName: first }}
        rates={cuts.rates}
      />
      {history && <CutHistoryModal artist={history} onClose={() => setHistory(null)} />}
      {assigning && (
        <AssignArtistsModal gallerist={detail} onDone={done} onClose={() => setAssigning(false)} />
      )}
      {reassign && (
        <ReassignModal
          artists={reassign.artists}
          from={detail.name}
          to={reassign.to}
          targets={others}
          onDone={done}
          onClose={() => setReassign(null)}
        />
      )}
      {deactivating && (
        <DeactivateGalleristModal
          gallerist={{ id: detail.id, name: detail.name }}
          artistNames={detail.managedArtists.map((a) => a.name)}
          unpaid={cuts.group?.unpaid ?? []}
          onDone={done}
          onClose={() => setDeactivating(false)}
        />
      )}
      {confirming && (
        <AdminConfirmModal
          icon={null}
          title={
            confirming === 'cancel-invite'
              ? `Cancel the invite to ${detail.name}?`
              : `Reactivate ${detail.name}?`
          }
          message={
            <p>
              {confirming === 'cancel-invite'
                ? 'The link in the email stops working, and any artist you assigned comes back to you. The account stays; nothing is deleted.'
                : 'They get their gallerist access back, with no artists: you assign them again. Recorded in the audit log.'}
            </p>
          }
          confirmLabel={confirming === 'cancel-invite' ? 'Cancel invite' : 'Reactivate'}
          busyLabel="Saving…"
          busy={busy}
          onConfirm={() => void run(confirming)}
          onCancel={() => setConfirming(null)}
        />
      )}
    </div>
  )
}
