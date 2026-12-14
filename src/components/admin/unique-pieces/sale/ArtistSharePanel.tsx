'use client'

import { useState } from 'react'
import c from 'classnames'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import { shortDay } from '@/lib/gallerists/stageLine'
import { formatMoneyCents } from '@/lib/money'
import type { SaleView } from '@/lib/uniqueSales/saleView'

import { Field } from './Field'
import { Row } from './SalePanels'
import type { ChangeSale } from './saleApi'

import styles from './Sale.module.scss'

const FORM_ID = 'pay-artist'

/** The artist's payout (docs/unique-sales UQ13): after the return window, against their invoice, once. */
export function ArtistSharePanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const { facts, payout, money } = sale
  const [paying, setPaying] = useState<'stripe' | 'hand' | null>(null)
  const why = sale.moves.find(({ to }) => to === 'artist_paid')?.why ?? null
  const amount = formatMoneyCents(money.artistCents, 'eur')

  return (
    <Panel title="Artist’s share">
      <dl className={styles.rows}>
        <Row label={facts.artistPaidAt ? `Paid to ${sale.artist}` : `For ${sale.artist}`}>
          {amount}
        </Row>
        {facts.artistPaidAt ? (
          <Row label="On">
            {shortDay(facts.artistPaidAt)}, {payout.transferId ? 'by Stripe' : 'by hand'}
          </Row>
        ) : (
          payout.payableSince && <Row label="Payable since">{shortDay(payout.payableSince)}</Row>
        )}
        {payout.transferId && (
          <Row label="In Stripe">
            <span className={detail.mono}>{payout.transferId}</span>
          </Row>
        )}
      </dl>
      {sale.status === 'delivered' && (
        <>
          {why && <p className={detail.panelText}>{why}</p>}
          {payout.unanswered && (
            <p className={detail.panelText}>
              A payment by Stripe got no answer, so it may have gone out. Press Pay by Stripe again
              after 5 minutes: it’s never sent twice.
            </p>
          )}
          {!why && !payout.stripeReady && (
            <p className={detail.panelText}>
              {sale.artist} hasn’t connected Stripe, so pay them from the bank and mark it here.
            </p>
          )}
          {sale.canManage && (
            <div className={detail.panelActions}>
              {payout.stripeReady && (
                <Button
                  variant="bare"
                  font="dashboard"
                  className={c(detail.btn, detail.btnCompact, detail.btnPrimary)}
                  disabled={why !== null}
                  label="Pay by Stripe…"
                  onClick={() => setPaying('stripe')}
                />
              )}
              <Button
                variant="bare"
                font="dashboard"
                className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
                disabled={why !== null || payout.unanswered}
                label="Mark as paid by hand…"
                onClick={() => setPaying('hand')}
              />
            </div>
          )}
        </>
      )}
      {paying && (
        <PayModal
          sale={sale}
          amount={amount}
          byStripe={paying === 'stripe'}
          change={change}
          onClose={() => setPaying(null)}
        />
      )}
    </Panel>
  )
}

function PayModal({
  sale,
  amount,
  byStripe,
  change,
  onClose,
}: {
  sale: SaleView
  amount: string
  byStripe: boolean
  change: ChangeSale
  onClose: () => void
}) {
  const [method, setMethod] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pay = async () => {
    setBusy(true)
    const failed = await change(
      `${sale.artist} is paid.`,
      'POST',
      byStripe ? { action: 'pay-by-stripe' } : { action: 'paid-by-hand', method, reference },
    )
    setBusy(false)
    if (failed) setError(failed)
    else onClose()
  }
  return (
    <AdminConfirmModal
      icon={null}
      title={byStripe ? `Pay ${sale.artist} ${amount}?` : `Mark ${amount} as paid?`}
      message={
        <form
          id={FORM_ID}
          className={form.form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void pay()
          }}
        >
          <p className={detail.nextStepSentence}>
            {byStripe
              ? `It goes to their Stripe account now, out of the gallery’s balance, for “${sale.title}”. It can’t be taken back from here. They get an email.`
              : `You’ve already paid ${sale.artist} for “${sale.title}” outside Stripe. Nothing is sent from here, and they get no email.`}
          </p>
          {!byStripe && (
            <>
              <Field
                id="sale-paid-method"
                label="How you paid"
                placeholder="SEPA, Wise…"
                maxLength={120}
                value={method}
                onChange={setMethod}
              />
              <Field
                id="sale-paid-reference"
                label="Reference"
                optional
                maxLength={120}
                value={reference}
                onChange={setReference}
              />
            </>
          )}
        </form>
      }
      warning={error}
      confirmLabel={byStripe ? `Pay ${amount}` : 'Mark as paid'}
      busyLabel={byStripe ? 'Paying…' : 'Saving…'}
      busy={busy}
      form={FORM_ID}
      onCancel={onClose}
    />
  )
}
