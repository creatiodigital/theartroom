'use client'

import { useId, useState } from 'react'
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
import { formatCutPct, INVALID_CUT, parseCutPct } from '@/lib/galleristCut/cutMath'
import type { CutHistoryEntry } from '@/lib/galleristCut/panel'
import { cutDay, cutExample, EXAMPLE_ARTIST_PRICE_CENTS } from '@/lib/galleristCut/panelView'
import { formatMoneyCents } from '@/lib/money'

import { setArtistCut } from './galleristsApi'
import styles from './Cuts.module.scss'

/**
 * Editing an artist's cut (docs/gallerist-cut GC2; admin-cuts, admin-cut-states): the cut button,
 * the % field with Save / Cancel, the live example under the row, the confirm dialog with the money
 * before and after, the history. The panel and the gallerist's page use the same pieces. Admin only.
 */

export type CutTarget = {
  id: string
  name: string
  firstName: string
  pct: number | null
}

export type CutGallerist = { name: string; firstName: string }

/** The commissions now, in percent, from Sales › Pricing (never a number in here). */
export type CutRates = { openPct: number; limitedPct: number }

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

  const start = (artist: CutTarget) => {
    setEditing(artist)
    setDraft(artist.pct === null ? '' : String(artist.pct))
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
    )
    setBusy(false)
    if (failed) {
      setError(failed)
      return
    }
    const { artist, pct } = confirming
    setConfirming(null)
    setEditing(null)
    onSaved(`${artist.name}’s cut is now ${formatCutPct(pct)}, for prints paid from now on.`)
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
 * gallerist's cut off (./CutSwitch): a plain 0%, nothing to edit.
 */
export function CutButton({
  artist,
  off,
  onEdit,
}: {
  artist: CutTarget
  off: boolean
  onEdit: () => void
}) {
  if (off) return <span className={styles.cutOff}>{formatCutPct(0)}</span>
  if (artist.pct === null) {
    return (
      <span className={styles.noCut}>
        <span className={styles.noCutTag}>
          <Warning size={14} weight="bold" aria-hidden />
          No cut set
        </span>
        <Button
          variant="secondary"
          font="dashboard"
          className={styles.setCut}
          label="Set cut"
          aria-label={`Set ${artist.name}’s cut`}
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
      aria-label={`${artist.name}’s cut: ${formatCutPct(artist.pct)}. Edit`}
      onClick={onEdit}
    >
      {formatCutPct(artist.pct)}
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
          aria-label={`Cut for ${artist.name}, in percent`}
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
 * The blue box under the row being edited: on a €200 artist price, open and limited, what the
 * gallery earns at today's rates, what the gallerist gets at the typed %, what the gallery keeps.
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
  const line = (label: string, ratePct: number) => {
    const ex = cutExample(EXAMPLE_ARTIST_PRICE_CENTS, ratePct, pct)
    return (
      <span>
        {label}: the gallery earns <strong>{euros(ex.commission)}</strong> ({formatCutPct(ratePct)}
        ). {gallerist.firstName} gets <strong>{euros(ex.cut)}</strong> ({formatCutPct(pct ?? 0)}),
        you keep <strong>{euros(ex.keep)}</strong>.
      </span>
    )
  }
  return (
    <div className={styles.example} aria-live="polite">
      <strong className={styles.exampleTitle}>
        On a print with an artist price of {wholeEuros(EXAMPLE_ARTIST_PRICE_CENTS)}
      </strong>
      {pct !== null && (
        <span className={styles.exampleLines}>
          {line('Open edition', rates.openPct)}
          {line('Limited edition', rates.limitedPct)}
        </span>
      )}
      <span>
        Was {cutText(artist.pct)}. Applies to prints paid from now on; sales already paid keep their
        cut. {artist.firstName}’s price and earnings don’t change.
      </span>
    </div>
  )
}

/** Save opens this: the money before and after, on a €200 open-edition print. */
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
  const before = cutExample(EXAMPLE_ARTIST_PRICE_CENTS, rates.openPct, artist.pct)
  const after = cutExample(EXAMPLE_ARTIST_PRICE_CENTS, rates.openPct, pct)
  const verb = artist.pct === null ? 'Set' : 'Change'
  return (
    <AdminConfirmModal
      icon={Percent}
      title={`${verb} ${artist.name}’s cut to ${formatCutPct(pct)}?`}
      message={
        <div className={styles.dialog}>
          <p>
            {gallerist.name} gets <strong>{formatCutPct(pct)}</strong> of the gallery commission on{' '}
            {artist.name}’s prints, instead of {cutText(artist.pct)}.
          </p>
          <table className={styles.compare}>
            <thead>
              <tr>
                <th scope="col">
                  On a {wholeEuros(EXAMPLE_ARTIST_PRICE_CENTS)} open-edition print
                </th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Gallery commission ({formatCutPct(rates.openPct)})</th>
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
          <ul className={styles.notes}>
            <li>
              <ClockClockwise size={16} weight="light" aria-hidden />
              From now on: prints paid before now keep {cutText(artist.pct)}.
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

/** "Lucía Ferrer's cut history": each period, newest first. */
export function CutHistoryModal({
  name,
  history,
  onClose,
}: {
  name: string
  history: CutHistoryEntry[]
  onClose: () => void
}) {
  return (
    <AdminConfirmModal
      icon={null}
      title={`${name}’s cut history`}
      message={
        <ul className={styles.history}>
          {history.map((entry, i) => (
            <li key={`${entry.from ?? 'start'}-${i}`}>
              <span>
                {entry.gallerist === null ? (
                  'No gallerist'
                ) : (
                  <>
                    {entry.pct === null ? 'No cut set' : <strong>{formatCutPct(entry.pct)}</strong>}{' '}
                    · {entry.gallerist}
                  </>
                )}
              </span>
              <span className={styles.historyWhen}>{periodWhen(entry)}</span>
            </li>
          ))}
        </ul>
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
        The cut for {count === 1 ? 'this artist' : 'these artists'} starts at{' '}
        <strong>no cut set</strong>. Set it in Team › Gallerists.
      </span>
    </p>
  )
}
