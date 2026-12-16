'use client'

import { useState, type FormEvent } from 'react'
import c from 'classnames'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Panel } from '@/components/admin/ui/Panel'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { Button } from '@/components/ui/Button'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { shortDay } from '@/lib/gallerists/stageLine'
import { formatMoneyCents } from '@/lib/money'
import {
  DELIVERY_METHODS,
  isDeliveryMethod,
  RISK_NOTES,
  type DeliveryMethod,
} from '@/lib/uniqueSales/sale'
import { parseShipping, shippingText, type SaleView } from '@/lib/uniqueSales/saleView'

import { Field, NoteField } from './Field'
import { Row } from './SalePanels'
import type { ChangeSale } from './saleApi'

import styles from './Sale.module.scss'

/** How it's delivered and who carries the risk: to start a sale, and before the buyer pays. */
export function DeliveryFields({
  method,
  riskNote,
  shipping,
  onChange,
}: {
  method: DeliveryMethod
  riskNote: string
  shipping: string
  onChange: (patch: Partial<{ method: DeliveryMethod; riskNote: string; shipping: string }>) => void
}) {
  return (
    <>
      <AdminSelect
        id="sale-delivery"
        label="Delivery"
        size="form"
        value={method}
        onChange={(value) =>
          isDeliveryMethod(value) &&
          // Another way to deliver it, another line about the risk.
          onChange({ method: value, riskNote: value === 'courier' ? '' : RISK_NOTES[value] })
        }
      >
        {DELIVERY_METHODS.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </AdminSelect>
      {method !== 'courier' && (
        <NoteField
          id="sale-risk"
          label="Who carries the risk"
          rows={2}
          value={riskNote}
          onChange={(value) => onChange({ riskNote: value })}
        />
      )}
      <Field
        id="sale-shipping"
        label="Shipping charged to the buyer, in euros"
        optional
        inputMode="decimal"
        value={shipping}
        onChange={(value) => onChange({ shipping: value })}
      />
    </>
  )
}

/** One Save for the panel: what it sends, and what is wrong with it. */
function useSave(change: ChangeSale) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async (done: string, body: Record<string, unknown>) => {
    setBusy(true)
    setError(await change(done, 'PATCH', body))
    setBusy(false)
  }
  return { busy, error, setError, save }
}

const CLOSED = ['released', 'refunded', 'artist_paid']

export function DeliveryPanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const { facts, money } = sale
  // Before the payment, the artist's answer included (UQ18).
  const waiting = sale.status === 'awaiting_artist' || sale.status === 'awaiting_payment'
  const courier = facts.deliveryMethod === 'courier'
  const { busy, error, setError, save } = useSave(change)
  const [terms, setTerms] = useState({
    method: facts.deliveryMethod,
    riskNote: facts.riskNote ?? '',
    shipping: shippingText(money.shippingCents),
  })
  const [tracking, setTracking] = useState({
    carrier: facts.carrier ?? '',
    trackingRef: facts.trackingRef ?? '',
    trackingUrl: facts.trackingUrl ?? '',
  })
  const editsTerms = sale.canManage && waiting
  const editsTracking =
    sale.canManage &&
    !waiting &&
    !CLOSED.includes(sale.status) &&
    (courier || facts.deliveryMethod === 'artist_ships')

  const onTerms = (event: FormEvent) => {
    event.preventDefault()
    const shippingCents = parseShipping(terms.shipping)
    if (shippingCents === undefined) {
      setError('Enter the shipping in euros, for example 43.50, or leave it empty.')
      return
    }
    void save('The delivery is saved.', {
      deliveryMethod: terms.method,
      riskNote: terms.riskNote,
      shippingCents,
    })
  }

  return (
    <Panel title="Delivery">
      {editsTerms ? (
        <form className={form.form} noValidate onSubmit={onTerms}>
          {sale.route && (
            <dl className={styles.rows}>
              <Row label="Route">{sale.route}</Row>
            </dl>
          )}
          <DeliveryFields
            {...terms}
            onChange={(patch) => setTerms((current) => ({ ...current, ...patch }))}
          />
          <SaveButton busy={busy} label="Save the delivery" />
        </form>
      ) : (
        <dl className={styles.rows}>
          <Row label="Delivery">
            {DELIVERY_METHODS.find(({ id }) => id === facts.deliveryMethod)?.label}
          </Row>
          {facts.riskNote && <Row label="Risk">{facts.riskNote}</Row>}
          {sale.route && <Row label="Route">{sale.route}</Row>}
          {facts.carrier && !editsTracking && <Row label="Courier">{facts.carrier}</Row>}
          {facts.trackingRef && !editsTracking && (
            <Row label="Tracking">
              {facts.trackingUrl ? (
                <a href={facts.trackingUrl} target="_blank" rel="noreferrer">
                  {facts.trackingRef}
                </a>
              ) : (
                facts.trackingRef
              )}
            </Row>
          )}
          {facts.shippedAt && <Row label="Shipped">{shortDay(facts.shippedAt)}</Row>}
          {facts.deliveredAt && <Row label="Delivered">{shortDay(facts.deliveredAt)}</Row>}
        </dl>
      )}
      {editsTracking && (
        <form
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void save('The tracking is saved.', tracking)
          }}
        >
          <div className={form.pair}>
            <Field
              id="sale-carrier"
              label="Courier"
              optional
              value={tracking.carrier}
              onChange={(carrier) => setTracking((t) => ({ ...t, carrier }))}
            />
            <Field
              id="sale-tracking"
              label="Tracking number"
              optional={!courier}
              value={tracking.trackingRef}
              onChange={(trackingRef) => setTracking((t) => ({ ...t, trackingRef }))}
            />
          </div>
          <Field
            id="sale-tracking-url"
            label="Tracking link"
            type="url"
            optional
            maxLength={500}
            value={tracking.trackingUrl}
            onChange={(trackingUrl) => setTracking((t) => ({ ...t, trackingUrl }))}
          />
          <SaveButton busy={busy} label="Save the tracking" />
        </form>
      )}
      {error && (
        <p role="alert" className={detail.error}>
          {error}
        </p>
      )}
    </Panel>
  )
}

function SaveButton({ busy, label }: { busy: boolean; label: string }) {
  return (
    <Button
      type="submit"
      variant="bare"
      font="dashboard"
      className={c(detail.btn, detail.btnCompact, detail.btnOutline, detail.btnSelfStart)}
      disabled={busy}
      label={busy ? 'Saving…' : label}
    />
  )
}

/** No original ships uninsured: without the reference there is no Ready for pickup. */
export function InsurancePanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const { facts, money } = sale
  const { busy, error, save } = useSave(change)
  const [reference, setReference] = useState(facts.insuranceRef ?? '')
  const edits =
    sale.canManage &&
    ['awaiting_artist', 'awaiting_payment', 'paid', 'packing', 'ready_for_pickup'].includes(
      sale.status,
    )
  return (
    <Panel
      title="Insurance"
      action={
        sale.status !== 'released' && (
          <StatusPill
            shape="tag"
            label={facts.insuranceRef ? 'Insured' : 'Required'}
            tone={facts.insuranceRef ? 'green' : 'red'}
          />
        )
      }
    >
      {edits ? (
        <form
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void save('The Secursus reference is saved.', { insuranceRef: reference })
          }}
        >
          <Field
            id="sale-insurance"
            label="Secursus reference"
            placeholder="Not booked yet"
            value={reference}
            onChange={setReference}
          />
          <SaveButton busy={busy} label="Save the reference" />
        </form>
      ) : (
        <dl className={styles.rows}>
          <Row label="Secursus reference">{facts.insuranceRef ?? 'Not booked yet'}</Row>
        </dl>
      )}
      <dl className={styles.rows}>
        <Row label="Insured value">
          {formatMoneyCents(money.priceCents, 'eur')}, the price of the piece on its invoice
        </Row>
        {money.insuranceCents !== null && money.insurancePct !== null && (
          <Row label="Premium">
            {formatMoneyCents(money.insuranceCents, 'eur')} ({formatCutPct(money.insurancePct)}),
            paid by the gallery
          </Row>
        )}
      </dl>
      <p className={detail.panelText}>
        No original ships uninsured: the sale can’t reach Ready for pickup without this reference.
        Insure the parcel on secursus.com by the pickup day at the latest.
      </p>
      {error && (
        <p role="alert" className={detail.error}>
          {error}
        </p>
      )}
    </Panel>
  )
}
