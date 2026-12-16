'use client'

import { useState, type ReactNode } from 'react'
import c from 'classnames'
import Link from 'next/link'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { formatDateTime } from '@/components/admin/orders/detail/orderDetailModel'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { formatMoneyCents } from '@/lib/money'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import type { SaleView } from '@/lib/uniqueSales/saleView'

import { BuyerFields, buyerBody, buyerFormOf } from './BuyerFields'
import { NoteField } from './Field'
import type { ChangeSale } from './saleApi'

import styles from './Sale.module.scss'

const euros = (cents: number) => formatMoneyCents(cents, 'eur')

export function Row({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The split, top to bottom: what comes in, the artist's, the gallery's, and what is left of it. */
export function MoneyPanel({ sale }: { sale: SaleView }) {
  const { money, facts } = sale
  return (
    <Panel title="Money" className={detail.sidePanel}>
      <dl className={styles.rows}>
        <Row label="Piece">{euros(money.priceCents)}</Row>
        <Row label="Shipping charged">
          {money.shippingCents === null ? 'None' : euros(money.shippingCents)}
        </Row>
        <Row label="VAT">{money.vatCents === null ? '[TO CONFIRM]' : euros(money.vatCents)}</Row>
        <Row
          label={facts.paidAt ? 'Buyer paid, before VAT' : 'Buyer pays, before VAT'}
          className={c(styles.rule, styles.strong)}
        >
          {euros(sale.totalCents)}
        </Row>
        <Row label="Artist earns" className={styles.rule}>
          {euros(money.artistCents)}
        </Row>
        <Row label="Gallery commission">
          {euros(money.galleryCents)} ({formatCutPct(money.commissionPct)} of the price
          {money.commissionSource === 'override' && ', this piece only'})
        </Row>
        <Row label="Insurance, paid by the gallery">
          {money.insuranceCents === null || money.insurancePct === null
            ? 'None'
            : `− ${euros(money.insuranceCents)} (${formatCutPct(money.insurancePct)}, Secursus)`}
        </Row>
        <Row label={money.cutFinal ? 'Gallerist cut' : 'Gallerist cut, today’s rate'}>
          {money.cut
            ? `− ${euros(money.cut.cents)} (${formatCutPct(money.cut.pct)} of the commission, ${money.cut.gallerist})`
            : 'None'}
        </Row>
        <Row label="Gallery keeps" className={c(styles.rule, styles.strong)}>
          {euros(money.keepsCents)}
        </Row>
      </dl>
      <p className={detail.panelText}>
        The commission comes out of the price of the piece. Shipping and VAT carry none, and the
        insurance is the gallery’s cost. All of it was fixed when the sale started
        {money.cutFinal
          ? ', and the gallerist’s cut when the buyer paid.'
          : '; the gallerist’s cut is fixed when the buyer pays.'}
      </p>
    </Panel>
  )
}

const LEFT = ['shipped', 'delivered', 'artist_paid', 'released', 'refunded']
const FORM_ID = 'sale-buyer'

export function BuyerPanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const { buyer, inquiry } = sale
  const [editing, setEditing] = useState(false)
  const { address } = buyer
  return (
    <Panel
      title="Buyer"
      className={detail.sidePanel}
      action={
        sale.canManage &&
        !LEFT.includes(sale.status) && (
          <Button
            variant="bare"
            font="dashboard"
            className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
            label="Edit buyer"
            onClick={() => setEditing(true)}
          />
        )
      }
    >
      <div className={styles.stack}>
        <span className={styles.name}>{buyer.name}</span>
        <a className={detail.textLink} href={`mailto:${buyer.email}`}>
          {buyer.email}
        </a>
        {buyer.phone && <span>{buyer.phone}</span>}
        {address && (
          <>
            <span>{[address.line1, address.line2].filter(Boolean).join(', ')}</span>
            <span>
              {[address.postalCode, address.city, address.state].filter(Boolean).join(' ')}
            </span>
          </>
        )}
        {buyer.country ? (
          <span>{getCountryName(buyer.country)}</span>
        ) : (
          <span className={detail.muted}>Country not known yet</span>
        )}
        {!address && <span className={detail.muted}>No address yet</span>}
      </div>
      {buyer.deliveryNotes && (
        <div className={styles.notes}>
          <span className={detail.muted}>Delivery notes:</span> {buyer.deliveryNotes}
        </div>
      )}
      {inquiry?.message && (
        <div className={styles.notes}>
          <span className={detail.muted}>They asked on {formatDateTime(inquiry.at)}:</span>{' '}
          {inquiry.message}
        </div>
      )}
      {editing && <BuyerModal sale={sale} change={change} onClose={() => setEditing(false)} />}
    </Panel>
  )
}

function BuyerModal({
  sale,
  change,
  onClose,
}: {
  sale: SaleView
  change: ChangeSale
  onClose: () => void
}) {
  const [buyer, setBuyer] = useState(() => buyerFormOf(sale.buyer))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    const failed = await change('The buyer’s details are saved.', 'PATCH', {
      buyer: buyerBody(buyer),
    })
    setBusy(false)
    if (failed) setError(failed)
    else onClose()
  }
  return (
    <AdminConfirmModal
      icon={null}
      size="wide"
      title="Edit the buyer"
      message={
        <form
          id={FORM_ID}
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <BuyerFields buyer={buyer} onChange={setBuyer} />
        </form>
      }
      warning={error}
      confirmLabel="Save"
      busyLabel="Saving…"
      busy={busy}
      form={FORM_ID}
      onCancel={onClose}
    />
  )
}

export function ArtistPanel({ sale }: { sale: SaleView }) {
  const { artistPanel } = sale
  return (
    <Panel title="Artist" className={detail.sidePanel}>
      <div className={styles.stack}>
        <span className={styles.name}>{sale.artist}</span>
        {artistPanel.shipsFrom && <span>Ships from {artistPanel.shipsFrom}</span>}
        <span className={detail.muted}>
          {artistPanel.addressOnFile ? 'Pickup address on file' : 'No pickup address yet'}
        </span>
        <span className={detail.muted}>
          {artistPanel.gallerist ? `Managed by ${artistPanel.gallerist}` : 'No gallerist'}
        </span>
        {artistPanel.email && (
          <a className={detail.textLink} href={`mailto:${artistPanel.email}`}>
            Email the artist
          </a>
        )}
      </div>
    </Panel>
  )
}

const STEP_LABELS = { work: 'The work', parcel: 'The packed parcel' } as const

/** The artist's packing (UQ19): look at it before Ready for pickup, beside the approved packing. */
export function PackingPanel({ sale }: { sale: SaleView }) {
  const packing = sale.packing
  if (!packing) return null
  return (
    <Panel
      title="Packing"
      subtitle={
        packing.packedAt
          ? `Packed by the artist on ${formatDateTime(packing.packedAt)}`
          : 'Not packed yet'
      }
    >
      <div className={styles.stack}>
        {sale.artistAsk.pickupDate && (
          <span>
            Ready for pickup on{' '}
            {new Date(sale.artistAsk.pickupDate).toLocaleDateString('en-US', {
              timeZone: 'UTC',
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </span>
        )}
        {packing.approved && (
          <Link className={detail.textLink} href={`/admin/unique-pieces/${sale.artworkId}`}>
            Compare with the packing our insurer approved
          </Link>
        )}
        <ul aria-label="Checklist" className={styles.photoLinks}>
          {packing.items.map(({ label, checked }) => (
            <li key={label}>
              {checked ? '✓' : '○'} {label}
            </li>
          ))}
        </ul>
        {(['work', 'parcel'] as const).map((step) => {
          const photos = packing.photos.filter((photo) => photo.step === step)
          return (
            <div key={step}>
              <span>
                {STEP_LABELS[step]}: {photos.length === 0 ? 'no photo yet' : ''}
              </span>
              {photos.length > 0 && (
                <ul aria-label={STEP_LABELS[step]} className={styles.photoLinks}>
                  {photos.map(({ id }, i) => (
                    <li key={id}>
                      <a
                        className={detail.textLink}
                        href={`/api/admin/unique-pieces/sales/${sale.id}/file?packing=${id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Photo {i + 1}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}

/** As it was sold: later edits of the artwork don't show here. */
export function PiecePanel({ sale }: { sale: SaleView }) {
  const { piece } = sale
  return (
    <Panel title="The piece, as sold" className={detail.sidePanel}>
      <div className={styles.stack}>
        <Link className={detail.textLink} href={`/dashboard/artworks/${sale.artworkId}/edit`}>
          {sale.title}
        </Link>
        {piece.line && <span>{piece.line}</span>}
        {piece.conditionNote && <span>Condition: {piece.conditionNote}</span>}
      </div>
      {piece.conditionPhotos.length > 0 && (
        <ul aria-label="Condition photos" className={styles.photoLinks}>
          {piece.conditionPhotos.map(({ index, label }) => (
            <li key={index}>
              <a
                className={detail.textLink}
                href={`/api/admin/unique-pieces/sales/${sale.id}/file?photo=${index}`}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      )}
      {piece.care.length > 0 && (
        <details>
          <summary className={detail.rawSummary}>Display and care</summary>
          <dl className={styles.rows}>
            {piece.care.map(({ title, text }) => (
              <Row key={title} label={title}>
                {text}
              </Row>
            ))}
          </dl>
        </details>
      )}
    </Panel>
  )
}

const EVENT_DOT: Record<string, string> = {
  status: detail.eventDark,
  payment: detail.eventDark,
  document: detail.eventMid,
}

export function TimelinePanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = async () => {
    setBusy(true)
    const failed = await change('Note added.', 'POST', { action: 'note', message: note })
    setBusy(false)
    setError(failed)
    if (!failed) setNote('')
  }
  return (
    <Panel title="Timeline">
      {sale.canManage && (
        <form
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <NoteField
            id="sale-note"
            label="Add a note, for the gallery only"
            rows={2}
            value={note}
            onChange={setNote}
          />
          {error && (
            <p role="alert" className={detail.error}>
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="bare"
            font="dashboard"
            className={c(detail.btn, detail.btnCompact, detail.btnOutline, detail.btnSelfStart)}
            disabled={busy || note.trim() === ''}
            label="Add note"
          />
        </form>
      )}
      <ol className={detail.timeline}>
        {sale.events.map((event) => (
          <li key={event.id} className={detail.event}>
            <span
              aria-hidden
              className={c(detail.eventDot, EVENT_DOT[event.kind] ?? detail.eventLight)}
            />
            <div className={detail.eventText}>
              <span className={detail.eventMessage}>{event.message}</span>
              <span className={detail.eventMeta}>
                {event.kind === 'note' ? `Note by ${event.by}` : event.by}
              </span>
            </div>
            <time dateTime={event.at} className={detail.eventTime}>
              {formatDateTime(event.at)}
            </time>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
