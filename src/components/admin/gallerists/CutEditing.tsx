'use client'

import { useId, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ClockCounterClockwise,
  ClockClockwise,
  PencilSimple,
  Percent,
  UserCircle,
  Warning,
} from '@phosphor-icons/react'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { formatCutPct, INVALID_CUT, parseCutPct, type CutKind } from '@/lib/galleristCut/cutMath'
import type { CutArtist, CutHistoryEntry } from '@/lib/galleristCut/panel'
import {
  cutDay,
  cutExample,
  EXAMPLE_ARTIST_PRICE_CENTS,
  EXAMPLE_ORIGINAL_PRICE_CENTS,
  originalsCutExample,
} from '@/lib/galleristCut/panelView'
import { formatMoneyCents } from '@/lib/money'

import { setArtistCut } from './galleristsApi'
import styles from './Cuts.module.scss'

/**
 * Editing an artist's cut (docs/gallerist-cut GC2; admin-cuts, admin-cut-states): the cut button,
 * the % field with Save / Cancel, the live example under the row, the confirm dialog with the money
 * before and after, the history. The panel and the gallerist's page use the same pieces. Admin only.
 *
 * Two cuts per artist (docs/unique-sales UQ2): on prints, and on originals, which only the super
 * admin edits (`canEdit`); the same field, example, dialog and history for both.
 */

/** The cut being edited: whose, which one, and what it is now. */
export type CutTarget = {
  id: string
  name: string
  firstName: string
  kind: CutKind
  pct: number | null
}

type CutOwner = Pick<CutArtist, 'id' | 'name' | 'firstName' | 'pct' | 'originals'>

const cutOn = (artist: CutOwner, kind: CutKind) =>
  kind === 'originals' ? artist.originals.pct : artist.pct
/** "originals cut", or just "cut" for prints, as before. */
const cutName = (kind: CutKind) => (kind === 'originals' ? 'originals cut' : 'cut')

export type CutGallerist = { name: string; firstName: string }

/** The commissions now, in percent, from Sales › Pricing (never a number in here). */
export type CutRates = { openPct: number; limitedPct: number; originalsPct: number | null }

const euros = (cents: number) => formatMoneyCents(cents, 'eur')
/** "€200": the example's round price, as drawn. */
const wholeEuros = (cents: number) => euros(cents).replace(/\.00$/, '')
const cutText = (pct: number | null) => (pct === null ? 'no cut set' : formatCutPct(pct))

/** One editor per page: which artist is open, the draft, the confirm, the save. */
export function useCutEditor(onSaved: (message: string) => void) {
  const router = useRouter()
  const [editing, setEditing] = useState<CutTarget | null>(null)
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [confirming, setConfirming] = useState<{ artist: CutTarget; pct: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const start = (artist: CutOwner, kind: CutKind = 'prints') => {
    const pct = cutOn(artist, kind)
    setEditing({ id: artist.id, name: artist.name, firstName: artist.firstName, kind, pct })
    setDraft(pct === null ? '' : String(pct))
    setInvalid(false)
    setError('')
  }
  const cancel = () => {
    setEditing(null)
    setInvalid(false)
  }
  /** Validates on Save, never while typing (feedback: no live validation). */
  const save = () => {
    if (!editing) return
    const pct = parseCutPct(draft)
    if (pct === null) {
      setInvalid(true)
      return
    }
    if (pct === editing.pct) {
      cancel()
      return
    }
    setConfirming({ artist: editing, pct })
  }
  const confirm = async () => {
    if (!confirming) return
    setBusy(true)
    setError('')
    const failed = await setArtistCut(
      confirming.artist.id,
      String(confirming.pct),
      confirming.artist.pct,
      confirming.artist.kind,
    )
    setBusy(false)
    if (failed) {
      setError(failed)
      return
    }
    const { artist, pct } = confirming
    setConfirming(null)
    setEditing(null)
    onSaved(
      `${artist.name}’s ${cutName(artist.kind)} is now ${formatCutPct(pct)}, for ${artist.kind} paid from now on.`,
    )
    router.refresh()
  }
  return {
    editing,
    draft,
    setDraft: (value: string) => {
      setDraft(value)
      if (invalid && parseCutPct(value) !== null) setInvalid(false)
    },
    invalid,
    isEditing: (artistId: string, kind: CutKind) =>
      editing?.id === artistId && editing.kind === kind,
    start,
    cancel,
    save,
    confirming,
    closeConfirm: () => {
      setConfirming(null)
      setError('')
    },
    confirm,
    busy,
    error,
  }
}

export type CutEditor = ReturnType<typeof useCutEditor>

/**
 * "20% ✎", or the amber "No cut set" with Set cut (decision 11). 0% is a normal cut. With the
 * gallerist's cut off (./CutSwitch): a plain 0%, nothing to edit. An originals cut that isn't set
 * stays quiet (no amber): nothing is sold with it yet. An admin who can't edit it reads it.
 */
export function CutButton({
  artist,
  kind = 'prints',
  off,
  canEdit = true,
  onEdit,
}: {
  artist: CutOwner
  kind?: CutKind
  off: boolean
  canEdit?: boolean
  onEdit: () => void
}) {
  const pct = cutOn(artist, kind)
  if (off) return <span className={styles.cutOff}>{formatCutPct(0)}</span>
  if (!canEdit) {
    return pct === null ? (
      <span className={styles.cutOff}>Not set</span>
    ) : (
      <span className={styles.cutText}>{formatCutPct(pct)}</span>
    )
  }
  if (pct === null) {
    return (
      <span className={styles.noCut}>
        {kind === 'prints' && (
          <span className={styles.noCutTag}>
            <Warning size={14} weight="bold" aria-hidden />
            No cut set
          </span>
        )}
        <Button
          variant="secondary"
          font="dashboard"
          className={styles.setCut}
          label="Set cut"
          aria-label={`Set ${artist.name}’s ${cutName(kind)}`}
          onClick={onEdit}
        />
      </span>
    )
  }
  return (
    <Button
      variant="bare"
      font="dashboard"
      className={styles.cutButton}
      aria-label={`${artist.name}’s ${cutName(kind)}: ${formatCutPct(pct)}. Edit`}
      onClick={onEdit}
    >
      {formatCutPct(pct)}
      <PencilSimple size={14} weight="light" aria-hidden />
    </Button>
  )
}

/** The % field in place of the cut button, with its error under it. */
export function CutInput({ editor }: { editor: CutEditor }) {
  const id = useId()
  const artist = editor.editing
  if (!artist) return null
  return (
    <span className={styles.field}>
      <span className={styles.inputWrap}>
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          size="bare"
          inputClassName={styles.input}
          value={editor.draft}
          invalid={editor.invalid}
          aria-label={`${artist.kind === 'originals' ? 'Originals cut' : 'Cut'} for ${artist.name}, in percent`}
          autoFocus
          autoComplete="off"
          onChange={(event) => editor.setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') editor.save()
            if (event.key === 'Escape') editor.cancel()
          }}
        />
        <span className={styles.pctSuffix} aria-hidden>
          %
        </span>
      </span>
      {editor.invalid && (
        <span role="alert" className={styles.fieldError}>
          {INVALID_CUT}
        </span>
      )}
    </span>
  )
}

export function CutEditActions({ editor }: { editor: CutEditor }) {
  return (
    <span className={styles.actions}>
      <Button variant="primary" font="dashboard" label="Save" onClick={editor.save} />
      <Button variant="secondary" font="dashboard" label="Cancel" onClick={editor.cancel} />
    </span>
  )
}

/**
 * The originals' commission is the super admin's to set, on Sales › Pricing. Until then there is no
 * money to show.
 */
function NoOriginalsRate() {
  return (
    <>
      The commission on originals isn’t set yet, so there is no example. Set it in{' '}
      <Link href="/admin/pricing" className={styles.ratesLink}>
        Sales › Pricing
      </Link>
      .
    </>
  )
}

/**
 * The blue box under the row being edited: on a €200 artist price, open and limited, what the
 * gallery earns at today's rates, what the gallerist gets at the typed %, what the gallery keeps.
 * For the originals cut, the same on an original sold at €1,000.
 */
export function CutExample({
  editor,
  gallerist,
  rates,
}: {
  editor: CutEditor
  gallerist: CutGallerist
  rates: CutRates
}) {
  const artist = editor.editing
  if (!artist) return null
  const pct = parseCutPct(editor.draft)
  const line = (label: string, ex: ReturnType<typeof cutExample>) => (
    <span>
      {label}the gallery earns <strong>{euros(ex.commission)}</strong> ({formatCutPct(ex.ratePct)}
      ). {gallerist.firstName} gets <strong>{euros(ex.cut)}</strong> ({formatCutPct(pct ?? 0)}), you
      keep <strong>{euros(ex.keep)}</strong>.
    </span>
  )
  const print = (ratePct: number) => cutExample(EXAMPLE_ARTIST_PRICE_CENTS, ratePct, pct)
  const originals = artist.kind === 'originals'
  let lines: ReactNode = null
  if (originals && rates.originalsPct === null) lines = <NoOriginalsRate />
  else if (pct !== null && originals && rates.originalsPct !== null) {
    const ex = originalsCutExample(EXAMPLE_ORIGINAL_PRICE_CENTS, rates.originalsPct, pct)
    lines = line('Out of that price, ', ex)
  } else if (pct !== null) {
    lines = (
      <>
        {line('Open edition: ', print(rates.openPct))}
        {line('Limited edition: ', print(rates.limitedPct))}
      </>
    )
  }
  return (
    <div className={styles.example} aria-live="polite">
      <strong className={styles.exampleTitle}>
        {originals
          ? `On an original sold at ${wholeEuros(EXAMPLE_ORIGINAL_PRICE_CENTS)}`
          : `On a print with an artist price of ${wholeEuros(EXAMPLE_ARTIST_PRICE_CENTS)}`}
      </strong>
      {lines && <span className={styles.exampleLines}>{lines}</span>}
      <span>
        Was {cutText(artist.pct)}. Applies to {artist.kind} paid from now on; sales already paid
        keep their cut. {artist.firstName}’s price and earnings don’t change.
      </span>
    </div>
  )
}

/** Save opens this: the money before and after, on a €200 open-edition print or a €1,000 original. */
export function ChangeCutModal({
  editor,
  gallerist,
  rates,
}: {
  editor: CutEditor
  gallerist: CutGallerist
  rates: CutRates
}) {
  const change = editor.confirming
  if (!change) return null
  const { artist, pct } = change
  const originals = artist.kind === 'originals'
  const ratePct = originals ? rates.originalsPct : rates.openPct
  const exampleAt = (cutPct: number | null) =>
    ratePct === null
      ? null
      : originals
        ? originalsCutExample(EXAMPLE_ORIGINAL_PRICE_CENTS, ratePct, cutPct)
        : cutExample(EXAMPLE_ARTIST_PRICE_CENTS, ratePct, cutPct)
  const before = exampleAt(artist.pct)
  const after = exampleAt(pct)
  const verb = artist.pct === null ? 'Set' : 'Change'
  return (
    <AdminConfirmModal
      icon={Percent}
      title={`${verb} ${artist.name}’s ${cutName(artist.kind)} to ${formatCutPct(pct)}?`}
      message={
        <div className={styles.dialog}>
          <p>
            {gallerist.name} gets <strong>{formatCutPct(pct)}</strong> of the gallery commission on{' '}
            {artist.name}’s {artist.kind}, instead of {cutText(artist.pct)}.
          </p>
          {before && after ? (
            <table className={styles.compare}>
              <thead>
                <tr>
                  <th scope="col">
                    {originals
                      ? `On an original sold at ${wholeEuros(EXAMPLE_ORIGINAL_PRICE_CENTS)}`
                      : `On a ${wholeEuros(EXAMPLE_ARTIST_PRICE_CENTS)} open-edition print`}
                  </th>
                  <th scope="col">Before</th>
                  <th scope="col">After</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Gallery commission ({formatCutPct(after.ratePct)})</th>
                  <td>{euros(before.commission)}</td>
                  <td>{euros(after.commission)}</td>
                </tr>
                <tr>
                  <th scope="row">{gallerist.firstName} gets</th>
                  <td>{euros(before.cut)}</td>
                  <td>
                    <strong>{euros(after.cut)}</strong>
                  </td>
                </tr>
                <tr>
                  <th scope="row">You keep</th>
                  <td>{euros(before.keep)}</td>
                  <td>
                    <strong>{euros(after.keep)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p>
              <NoOriginalsRate />
            </p>
          )}
          <ul className={styles.notes}>
            <li>
              <ClockClockwise size={16} weight="light" aria-hidden />
              From now on: {artist.kind} paid before now keep {cutText(artist.pct)}.
            </li>
            <li>
              <UserCircle size={16} weight="light" aria-hidden />
              {artist.firstName}’s price and what they earn don’t change. They aren’t told.
            </li>
            <li>
              <ClockCounterClockwise size={16} weight="light" aria-hidden />
              Recorded in the cut history and the audit log.
            </li>
          </ul>
        </div>
      }
      warning={editor.error || undefined}
      confirmLabel={`${verb} to ${formatCutPct(pct)}`}
      busyLabel="Saving…"
      busy={editor.busy}
      onConfirm={() => void editor.confirm()}
      onCancel={editor.closeConfirm}
    />
  )
}

const periodWhen = (entry: CutHistoryEntry) =>
  entry.from && entry.to
    ? `${cutDay(entry.from)} to ${cutDay(entry.to)}`
    : entry.from
      ? `since ${cutDay(entry.from)}${entry.by ? `, by ${entry.by}` : ''}`
      : entry.to
        ? `until ${cutDay(entry.to)}`
        : 'now'

function HistoryList({ title, history }: { title: string; history: CutHistoryEntry[] }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className={styles.historyTitle}>
        {title}
      </h3>
      <ul className={styles.history}>
        {history.map((entry, i) => (
          <li key={`${entry.from ?? 'start'}-${i}`}>
            <span>
              {entry.gallerist === null ? (
                'No gallerist'
              ) : (
                <>
                  {entry.pct === null ? 'No cut set' : <strong>{formatCutPct(entry.pct)}</strong>} ·{' '}
                  {entry.gallerist}
                </>
              )}
            </span>
            <span className={styles.historyWhen}>{periodWhen(entry)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Lucía Ferrer's cut history": each period, newest first, prints and originals apart. */
export function CutHistoryModal({
  artist,
  onClose,
}: {
  artist: Pick<CutArtist, 'name' | 'history' | 'originals'>
  onClose: () => void
}) {
  return (
    <AdminConfirmModal
      icon={null}
      title={`${artist.name}’s cut history`}
      message={
        <div className={styles.histories}>
          <HistoryList title="Prints" history={artist.history} />
          <HistoryList title="Originals" history={artist.originals.history} />
        </div>
      }
      cancelLabel={null}
      confirmLabel="Done"
      onConfirm={onClose}
      onCancel={onClose}
    />
  )
}

/** The one new line in Assign / Move / Managed by (admin-cut-states §4). */
export function CutStartsNote({ count }: { count: number }) {
  return (
    <p className={styles.startsNote}>
      <Percent size={16} weight="light" aria-hidden />
      <span>
        The cuts for {count === 1 ? 'this artist' : 'these artists'}, on prints and on originals,
        start at <strong>no cut set</strong>. Set them in Team › Gallerists.
      </span>
    </p>
  )
}
