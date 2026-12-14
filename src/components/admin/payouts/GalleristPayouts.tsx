'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { DownloadSimple, FileText, HandCoins, Scales } from '@phosphor-icons/react'
import c from 'classnames'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { initialsOf } from '@/components/admin/ui/initials'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { SegmentedControl } from '@/components/admin/ui/SegmentedControl'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { editionNumbersText, formatDay } from '@/lib/artistSales/salesView'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { monthName } from '@/lib/galleristCut/salesView'
import { soldLabel, soldNumber } from '@/lib/galleristCut/soldCount'
import {
  carriedFromLabel,
  carriedReason,
  carriedToLabel,
  checkMarkPaid,
  checkSettle,
  MAX_NOTE,
  methodLabel,
  methodShort,
  nameList,
  PAY_METHODS,
  readyToPay,
  statementCsvFilename,
  statementMonth,
  statementsCsvFilename,
  statementsToCsv,
  statementToCsv,
  statementTotals,
  type StatementRow,
} from '@/lib/galleristCut/statementsView'
import { formatMoneyCents } from '@/lib/money'

import { PAYOUTS_SUB, PayoutsSwitch } from './PayoutsSwitch'

import list from '@/components/admin/gallerists/Gallerists.module.scss'
import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import payouts from './Payouts.module.scss'
import styles from './GalleristPayouts.module.scss'

type StatusFilter = 'all' | 'to-pay' | 'paid'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const download = (csv: string, filename: string) => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** A settle note on the row: its first words; the Statement dialog has all of it. */
const shortNote = (note: string) => (note.length > 60 ? `${note.slice(0, 57)}…` : note)

const nextMonthName = (row: StatementRow) => monthName((row.month % 12) + 1)

function Status({ row }: { row: StatementRow }) {
  if (row.status === 'settled' && row.paid) {
    return (
      <>
        <StatusPill label={`Settled ${formatDay(row.paid.paidAt)}`} tone="gray" shape="tag" />
        {row.paid.reference && <div className={list.sub}>{shortNote(row.paid.reference)}</div>}
      </>
    )
  }
  if (row.paid) {
    const method = methodShort(row.paid.method)
    return (
      <>
        <StatusPill label={`Paid ${formatDay(row.paid.paidAt)}`} tone="green" shape="tag" />
        <div className={list.sub}>
          {row.paid.reference ? `${method} · ref ${row.paid.reference}` : method}
        </div>
      </>
    )
  }
  if (row.status === 'to-pay') return <StatusPill label="To pay" tone="amber" shape="tag" />
  if (row.status === 'open') {
    return (
      <>
        <StatusPill label="Open" tone="gray" shape="tag" />
        <div className={list.sub}>Closes on 1 {nextMonthName(row)}</div>
      </>
    )
  }
  const reason = carriedReason(row)
  return (
    <>
      <StatusPill label={carriedToLabel(row)} tone="gray" shape="tag" />
      {reason && <div className={list.sub}>{reason}</div>}
    </>
  )
}

/** "settled 4 Dec 2026 · “Wrote it off.” · recorded by …", "paid 5 Mar 2024 by SEPA transfer, …". */
function recordedText(row: StatementRow): string {
  if (!row.paid) return row.status === 'to-pay' ? ' · to pay' : ''
  const day = formatDay(row.paid.paidAt, true)
  if (row.status === 'settled') {
    return ` · settled ${day}${row.paid.reference ? ` · “${row.paid.reference}”` : ''} · recorded by ${row.paid.recordedByName}`
  }
  return ` · paid ${day} by ${methodLabel(row.paid.method)}${
    row.paid.reference ? `, ref ${row.paid.reference}` : ''
  }${row.paid.invoiceNumber ? `, invoice ${row.paid.invoiceNumber}` : ''} · recorded by ${row.paid.recordedByName}`
}

/** A statement's lines, as the gallerist sees them on their Sales page, and its CSV. */
function StatementModal({ row, onClose }: { row: StatementRow; onClose: () => void }) {
  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title={`${row.gallerist.name} · ${statementMonth(row)} statement`}
      message={
        <div className={styles.statement}>
          <p className={styles.statementSub}>
            {soldLabel(row.sold)} · {formatMoneyCents(row.totalCents, row.currency)}
            {recordedText(row)}
          </p>
          <DataTable className={styles.lines}>
            <thead>
              <tr>
                <th scope="col">Delivered</th>
                <th scope="col">Artwork</th>
                <th scope="col">Artist</th>
                <th scope="col">Edition</th>
                <th scope="col" className={payouts.alignRight}>
                  Cut
                </th>
                <th scope="col" className={payouts.alignRight}>
                  Earned
                </th>
              </tr>
            </thead>
            <tbody>
              {row.carriedIn && (
                <tr>
                  <td />
                  <td colSpan={4}>
                    <span className={list.name}>{carriedFromLabel(row)}</span>
                  </td>
                  <td
                    className={c(
                      payouts.amount,
                      payouts.cellAmount,
                      row.carriedIn.cents < 0 && styles.negative,
                    )}
                  >
                    {formatMoneyCents(row.carriedIn.cents, row.currency)}
                  </td>
                </tr>
              )}
              {row.rows.map((line) => (
                <tr key={line.key}>
                  <td className={payouts.cellDate}>{formatDay(line.deliveredAt)}</td>
                  <td>
                    <span className={list.name}>{line.artworkTitle}</span>
                    {line.kind === 'refund' && (
                      <div className={list.sub}>
                        Refunded{line.refundedAt ? ` ${formatDay(line.refundedAt)}` : ''}, taken
                        back
                      </div>
                    )}
                  </td>
                  <td>{line.artistName}</td>
                  <td>
                    {line.edition.kind === 'open'
                      ? 'Open edition'
                      : line.edition.kind === 'original'
                        ? 'Original'
                        : `No. ${editionNumbersText(line.edition.numbers)} of ${line.edition.editionSize} · ${line.edition.variantName}`}
                  </td>
                  <td className={payouts.amount}>{formatCutPct(line.cutPct)}</td>
                  <td
                    className={c(
                      payouts.amount,
                      payouts.cellAmount,
                      line.cents < 0 && styles.negative,
                    )}
                  >
                    {formatMoneyCents(line.cents, line.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={5}>
                  Total
                </th>
                <td className={c(payouts.amount, payouts.footTotal)}>
                  {formatMoneyCents(row.totalCents, row.currency)}
                </td>
              </tr>
            </tfoot>
          </DataTable>
        </div>
      }
      confirmLabel="Download CSV"
      cancelLabel="Done"
      onConfirm={() => download(statementToCsv(row), statementCsvFilename(row))}
      onCancel={onClose}
    />
  )
}

const FORM_ID = 'mark-statement-paid'

/** Mark paid (GC4): records the payment and emails the gallerist; moves no money. */
function MarkPaidModal({
  row,
  today,
  onClose,
  onDone,
}: {
  row: StatementRow
  /** YYYY-MM-DD in Europe/Madrid. */
  today: string
  onClose: () => void
  onDone: (message: string) => void
}) {
  const first = row.gallerist.firstName || row.gallerist.name
  const amount = formatMoneyCents(row.totalCents, row.currency)
  const month = statementMonth(row).split(' ')[0]
  const [method, setMethod] = useState<string>(PAY_METHODS[0].id)
  const [paidOn, setPaidOn] = useState(today)
  const [reference, setReference] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const fields = { method, paidOn, reference, invoiceNumber }
    // Checked on submit only, as the server checks it again.
    const checked = checkMarkPaid(fields, row, today)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/admin/gallerist-statements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          galleristId: row.gallerist.id,
          year: row.year,
          month: row.month,
          currency: row.currency,
          totalCents: row.totalCents,
          ...fields,
        }),
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string; emailed?: boolean }
      if (!res.ok) {
        setError(body.error ?? 'That didn’t work. Please try again.')
        setBusy(false)
        return
      }
      onDone(
        body.emailed
          ? `${row.gallerist.name}’s ${month} statement is marked paid. ${first} gets an email.`
          : `${row.gallerist.name}’s ${month} statement is marked paid. The email to ${first} didn’t go out: let them know yourself.`,
      )
    } catch {
      setError('That didn’t work. Please try again.')
      setBusy(false)
    }
  }

  return (
    <AdminConfirmModal
      icon={HandCoins}
      size="wide"
      title={`Mark ${row.gallerist.name}’s ${month} statement as paid?`}
      message={
        <form id={FORM_ID} className={form.form} onSubmit={submit} noValidate>
          <p className={styles.statementSub}>
            {statementMonth(row)} · {soldLabel(row.sold)}
            {row.artists.length > 0 ? ` · cuts earned on ${nameList(row.artists)}` : ''}
            {row.carriedIn
              ? ` · ${carriedFromLabel(row).replace('Carried', 'carried')} ${formatMoneyCents(row.carriedIn.cents, row.currency)}`
              : ''}
            .
          </p>
          <div className={styles.amountBox}>
            <span>Amount to pay</span>
            <strong>{amount}</strong>
          </div>
          <div className={form.pair}>
            <AdminSelect
              id="statement-method"
              label="Method"
              size="form"
              value={method}
              onChange={setMethod}
            >
              {PAY_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </AdminSelect>
            <div className={form.field}>
              <label className={form.label} htmlFor="statement-paid-on">
                Paid on
              </label>
              <Input
                id="statement-paid-on"
                type="date"
                size="bare"
                inputClassName={form.input}
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
              />
            </div>
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor="statement-reference">
              Reference <span className={form.hint}>(optional)</span>
            </label>
            <Input
              id="statement-reference"
              size="bare"
              inputClassName={form.input}
              value={reference}
              maxLength={100}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor="statement-invoice">
              {first}’s invoice number <span className={form.hint}>(optional)</span>
            </label>
            <Input
              id="statement-invoice"
              size="bare"
              inputClassName={form.input}
              value={invoiceNumber}
              maxLength={100}
              placeholder="e.g. 2026-014"
              onChange={(e) => setInvoiceNumber(e.target.value)}
            />
            <span className={styles.help}>
              If {first} invoices the gallery for their commission. Ask your accountant how to
              handle VAT on these.
            </span>
          </div>
          <p className={styles.help}>
            {first} gets an email: “We paid your {month} statement: {amount}.” This doesn’t move any
            money; you pay by your usual transfer.
          </p>
        </form>
      }
      warning={error || undefined}
      confirmLabel="Mark paid"
      busyLabel="Saving…"
      busy={busy}
      form={FORM_ID}
      onCancel={onClose}
    />
  )
}

const SETTLE_FORM_ID = 'settle-gallerist-balance'

/**
 * Settle… (Q-GC4): a deactivated gallerist's negative balance, settled by hand with a note.
 * Records only: no email, no money moves.
 */
function SettleModal({
  row,
  today,
  onClose,
  onDone,
}: {
  row: StatementRow & { settle: { balanceCents: number } }
  /** YYYY-MM-DD in Europe/Madrid. */
  today: string
  onClose: () => void
  onDone: (message: string) => void
}) {
  const first = row.gallerist.firstName || row.gallerist.name
  const balance = formatMoneyCents(row.settle.balanceCents, row.currency)
  const [settledOn, setSettledOn] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    // Checked on submit only, as the server checks it again.
    const checked = checkSettle({ settledOn, note }, today)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/admin/gallerist-statements/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          galleristId: row.gallerist.id,
          currency: row.currency,
          totalCents: row.settle.balanceCents,
          settledOn,
          note,
        }),
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        setError(body.error ?? 'That didn’t work. Please try again.')
        setBusy(false)
        return
      }
      onDone(`${row.gallerist.name}’s balance of ${balance} is settled.`)
    } catch {
      setError('That didn’t work. Please try again.')
      setBusy(false)
    }
  }

  return (
    <AdminConfirmModal
      icon={Scales}
      size="wide"
      title={`Settle ${row.gallerist.name}’s balance?`}
      message={
        <form id={SETTLE_FORM_ID} className={form.form} onSubmit={submit} noValidate>
          <p className={styles.statementSub}>
            {first} is deactivated, and refunds after they were paid are larger than their cuts
            since. No new cuts will cover it, so settle it your way and note how.
          </p>
          <div className={styles.amountBox}>
            <span>Balance</span>
            <strong className={c(row.settle.balanceCents < 0 && styles.negative)}>{balance}</strong>
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor="settle-on">
              Settled on
            </label>
            <Input
              id="settle-on"
              type="date"
              size="bare"
              inputClassName={form.input}
              value={settledOn}
              onChange={(e) => setSettledOn(e.target.value)}
            />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor="settle-note">
              Note
            </label>
            <textarea
              id="settle-note"
              className={c(form.input, styles.note)}
              rows={3}
              value={note}
              maxLength={MAX_NOTE}
              placeholder={`e.g. ${first} paid it back by transfer on 3 Dec.`}
              onChange={(e) => setNote(e.target.value)}
            />
            <span className={styles.help}>
              How you settled it: {first} paid it back, you wrote it off, or something else.
            </span>
          </div>
          <p className={styles.help}>
            This records it in the statements and the audit log. No email goes out and no money
            moves.
          </p>
        </form>
      }
      warning={error || undefined}
      confirmLabel="Settle balance"
      busyLabel="Saving…"
      busy={busy}
      form={SETTLE_FORM_ID}
      onCancel={onClose}
    />
  )
}

type Props = {
  statements: StatementRow[]
  /** This year in Europe/Madrid: the Year filter's default. */
  year: number
  /** Today, YYYY-MM-DD in Europe/Madrid: Mark paid's default day. */
  today: string
}

/**
 * Payouts › Gallerists (docs/gallerist-cut GC4, admin-gallerist-payouts.dc.html): each
 * gallerist's monthly statement, To pay or Paid, its lines, and Mark paid. Admin only.
 */
export function GalleristPayouts({ statements, year: thisYear, today }: Props) {
  const router = useRouter()
  const [year, setYear] = useState<number | 'all'>(thisYear)
  const [gallerist, setGallerist] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [viewing, setViewing] = useState<StatementRow | null>(null)
  const [paying, setPaying] = useState<StatementRow | null>(null)
  const [settling, setSettling] = useState<
    (StatementRow & { settle: { balanceCents: number } }) | null
  >(null)
  const [done, setDone] = useState('')

  const years = useMemo(() => {
    const set = new Set(statements.map((s) => s.year))
    set.add(thisYear)
    return [...set].sort((a, b) => b - a)
  }, [statements, thisYear])
  const gallerists = useMemo(() => {
    const byId = new Map(statements.map((s) => [s.gallerist.id, s.gallerist.name]))
    return [...byId].sort((a, b) => a[1].localeCompare(b[1]))
  }, [statements])

  const inScope = statements.filter(
    (s) => (year === 'all' || s.year === year) && (!gallerist || s.gallerist.id === gallerist),
  )
  // To pay: what needs the admin (a month to pay, a balance to settle); Paid: paid or settled.
  const needsAction = (s: StatementRow) => s.status === 'to-pay' || s.settle !== null
  const toPayCount = inScope.filter(needsAction).length
  const shown = inScope.filter(
    (s) =>
      status === 'all' ||
      (status === 'paid' ? s.status === 'paid' || s.status === 'settled' : needsAction(s)),
  )
  const ready = readyToPay(statements)

  return (
    <div className={payouts.page}>
      <AdminPageHeader
        eyebrow="Sales"
        title="Payouts"
        description={PAYOUTS_SUB}
        actions={
          <Button
            variant="bare"
            font="dashboard"
            className={payouts.export}
            disabled={shown.length === 0}
            onClick={() => download(statementsToCsv(shown), statementsCsvFilename(year))}
          >
            <DownloadSimple size={16} weight="light" aria-hidden />
            Export CSV
          </Button>
        }
      />

      <div>
        <PayoutsSwitch value="gallerists" />
      </div>

      {done && (
        <FeedbackBar tone="success" onDismiss={() => setDone('')}>
          {done}
        </FeedbackBar>
      )}

      {ready && (
        <Callout tone="amber" icon={HandCoins} title={ready.title}>
          {ready.text}
        </Callout>
      )}

      <ListPanel
        label="Statements"
        toolbar={
          <div className={payouts.filters}>
            <AdminSelect
              label="Year"
              hideLabel
              id="statement-year"
              value={String(year)}
              onChange={(v) => setYear(v === 'all' ? 'all' : Number(v))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
              <option value="all">All years</option>
            </AdminSelect>
            <AdminSelect
              label="Gallerist"
              hideLabel
              id="statement-gallerist"
              minWidth={200}
              value={gallerist}
              onChange={setGallerist}
            >
              <option value="">All gallerists</option>
              {gallerists.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </AdminSelect>
            <SegmentedControl<StatusFilter>
              label="Status"
              options={[
                { id: 'all', label: 'All' },
                { id: 'to-pay', label: toPayCount ? `To pay (${toPayCount})` : 'To pay' },
                { id: 'paid', label: 'Paid' },
              ]}
              value={status}
              onChange={setStatus}
            />
          </div>
        }
        count={statements.length > 0 ? plural(shown.length, 'statement', 'statements') : undefined}
      >
        {statements.length === 0 ? (
          <EmptyState
            title="No gallerist statements yet."
            text="A gallerist’s month becomes a statement on the 1st of the next month, once orders of their artists are Done."
          />
        ) : shown.length === 0 ? (
          <EmptyState title="No statements match these filters." />
        ) : (
          <DataTable className={c(payouts.table, styles.table)}>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Gallerist</th>
                <th scope="col" className={payouts.alignRight}>
                  Prints
                </th>
                <th scope="col" className={payouts.alignRight}>
                  Cuts
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className={styles.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key} className={payouts.row}>
                  <td className={styles.month}>{statementMonth(row)}</td>
                  <td>
                    <span className={styles.gallerist}>
                      <span aria-hidden className={list.avatar}>
                        {initialsOf(row.gallerist.name)}
                      </span>
                      <span className={list.who}>
                        <span className={list.name}>{row.gallerist.name}</span>
                        {row.gallerist.email && (
                          <span className={list.sub}>{row.gallerist.email}</span>
                        )}
                      </span>
                    </span>
                  </td>
                  <td className={payouts.amount}>{soldNumber(row.sold)}</td>
                  <td
                    className={c(
                      payouts.amount,
                      payouts.cellAmount,
                      row.totalCents < 0 && styles.negative,
                    )}
                  >
                    {formatMoneyCents(row.totalCents, row.currency)}
                  </td>
                  <td>
                    <Status row={row} />
                  </td>
                  <td>
                    <span className={styles.actions}>
                      <Button
                        variant="bare"
                        font="dashboard"
                        className={payouts.export}
                        onClick={() => setViewing(row)}
                        aria-label={`${row.gallerist.name}’s ${statementMonth(row)} statement`}
                      >
                        <FileText size={16} weight="light" aria-hidden />
                        Statement
                      </Button>
                      {row.status === 'to-pay' && (
                        <Button
                          variant="primary"
                          font="dashboard"
                          className={styles.markPaid}
                          label="Mark paid…"
                          onClick={() => setPaying(row)}
                          aria-label={`Mark ${row.gallerist.name}’s ${statementMonth(row)} statement paid`}
                        />
                      )}
                      {row.settle && (
                        <Button
                          variant="bare"
                          font="dashboard"
                          className={c(payouts.export, styles.markPaid)}
                          label="Settle…"
                          onClick={() => setSettling({ ...row, settle: row.settle! })}
                          aria-label={`Settle ${row.gallerist.name}’s balance`}
                        />
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  {year === 'all' ? 'Total, all years' : `Total in ${year}`}
                </th>
                <td className={c(payouts.amount, payouts.footTotal)}>{statementTotals(shown)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </DataTable>
        )}
      </ListPanel>

      {viewing && <StatementModal row={viewing} onClose={() => setViewing(null)} />}
      {settling && (
        <SettleModal
          row={settling}
          today={today}
          onClose={() => setSettling(null)}
          onDone={(message) => {
            setSettling(null)
            setDone(message)
            router.refresh()
          }}
        />
      )}
      {paying && (
        <MarkPaidModal
          row={paying}
          today={today}
          onClose={() => setPaying(null)}
          onDone={(message) => {
            setPaying(null)
            setDone(message)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
