'use client'

import { useState } from 'react'
import c from 'classnames'
import Link from 'next/link'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { Callout } from '@/components/admin/ui/Callout'
import { CopyButton, CopyField } from '@/components/admin/ui/CopyField'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import { shortDay } from '@/lib/gallerists/stageLine'
import { formatMoneyCents } from '@/lib/money'
import { formatIban } from '@/lib/uniqueSales/bankTransfer'
import { PAYMENT_LABELS, transferMessage, type SaleView } from '@/lib/uniqueSales/saleView'

import { Field } from './Field'
import { Row } from './SalePanels'
import type { ChangeSale } from './saleApi'

import styles from './Sale.module.scss'

/**
 * How the buyer pays (docs/unique-sales UQ12): the bank details with this sale's reference, or a
 * Stripe link for this sale alone. Both by email from the gallery: nothing is sent from here.
 */
export function PaymentPanel({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const { payment, facts } = sale
  const waiting = sale.status === 'awaiting_payment'
  const until = payment.offerValidUntil
  const [day, setDay] = useState(until?.slice(0, 10) ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (...args: Parameters<ChangeSale>) => {
    setBusy(true)
    setError(await change(...args))
    setBusy(false)
  }

  return (
    <Panel title="Payment">
      <dl className={styles.rows}>
        <Row label={facts.paidAt ? 'Paid' : 'To pay'}>
          {formatMoneyCents(sale.totalCents, 'eur')}, before VAT
        </Row>
        {facts.paidAt && (
          <Row label="On">
            {shortDay(facts.paidAt)}
            {payment.method && `, by ${PAYMENT_LABELS[payment.method].toLowerCase()}`}
          </Row>
        )}
        {payment.paymentIntentId && (
          <Row label="In Stripe">
            <span className={detail.mono}>{payment.paymentIntentId}</span>
          </Row>
        )}
        {waiting && until && <Row label="The offer stands until">{shortDay(until)}</Row>}
      </dl>

      {waiting && sale.canManage && (
        <>
          {payment.linkUrl ? (
            <>
              <CopyField label="Payment link" value={payment.linkUrl} copyValue={payment.linkUrl} />
              <p className={detail.panelText}>
                For this sale and this amount, and good for one payment. Close it to change the
                shipping charged, or to be paid by bank transfer.
              </p>
            </>
          ) : payment.bank ? (
            <div>
              <CopyField
                label="Account"
                value={payment.bank.accountName}
                copyValue={payment.bank.accountName}
              />
              <CopyField
                label="IBAN"
                value={formatIban(payment.bank.iban)}
                copyValue={payment.bank.iban}
              />
              <CopyField label="BIC" value={payment.bank.bic} copyValue={payment.bank.bic} />
              <CopyField label="Reference" value={sale.ref} copyValue={sale.ref} />
            </div>
          ) : (
            <Callout
              tone="amber"
              title="The gallery’s bank details aren’t set yet."
              action={
                <Link className={detail.textLink} href="/admin/pricing">
                  Add them in Pricing
                </Link>
              }
            >
              Until then this sale can only be paid by link.
            </Callout>
          )}
          <div className={detail.panelActions}>
            {payment.linkUrl ? (
              <Button
                variant="bare"
                font="dashboard"
                className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
                disabled={busy}
                label="Close the link"
                onClick={() =>
                  void run('The payment link is closed.', 'POST', { action: 'close-link' })
                }
              />
            ) : (
              <>
                {payment.bank && (
                  <CopyButton
                    value={transferMessage(
                      { ...sale, offerValidUntil: until },
                      payment.bank,
                      formatIban(payment.bank.iban),
                    )}
                    label="Copy all for an email"
                  />
                )}
                <Button
                  variant="bare"
                  font="dashboard"
                  className={c(detail.btn, detail.btnCompact, detail.btnOutline)}
                  disabled={busy}
                  label="Create a payment link"
                  onClick={() =>
                    void run('The payment link is ready to copy.', 'POST', {
                      action: 'create-link',
                    })
                  }
                />
              </>
            )}
          </div>
          <form
            className={styles.inline}
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              void run('The offer’s last day is saved.', 'PATCH', { offerValidUntil: day })
            }}
          >
            <Field
              id="sale-offer-until"
              label="Offer valid until"
              type="date"
              value={day}
              onChange={setDay}
            />
            <Button
              type="submit"
              variant="bare"
              font="dashboard"
              className={c(detail.btn, detail.btnOutline)}
              disabled={busy || day === (until?.slice(0, 10) ?? '')}
              label="Save the date"
            />
          </form>
        </>
      )}
      {error && (
        <p role="alert" className={detail.error}>
          {error}
        </p>
      )}
    </Panel>
  )
}
