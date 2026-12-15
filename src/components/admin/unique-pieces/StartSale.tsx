'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import form from '@/components/admin/AddArtistModal/AddArtistModal.module.scss'
import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { recountNavBadges } from '@/components/admin/shell/useNavBadges'
import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Callout } from '@/components/admin/ui/Callout'
import { Panel } from '@/components/admin/ui/Panel'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import type { InquiryForSale } from '@/lib/inquiry/inquiries'
import { INVALID_PRICE, parsePriceCents } from '@/lib/uniqueSales/piece'
import type { DeliveryMethod } from '@/lib/uniqueSales/sale'
import type { PieceForSale } from '@/lib/uniqueSales/saleRead'
import {
  isPaymentMethod,
  parseShipping,
  PAYMENT_LABELS,
  salePath,
  shippingText,
  UNIQUE_PIECES_PATH,
  type PaymentMethod,
} from '@/lib/uniqueSales/saleView'

import { BuyerFields, buyerBody, buyerFormOf } from './sale/BuyerFields'
import { DeliveryFields } from './sale/DeliveryPanel'
import { Field } from './sale/Field'
import { sendSale } from './sale/saleApi'

import styles from './sale/Sale.module.scss'

/**
 * Starts a sale of an original (docs/unique-sales UQ11), by hand or from an inquiry, whose buyer and
 * piece come filled in. The server freezes the price, the commission and the piece, and reserves it.
 * No board draws this page: it's made of the admin's own form.
 */
export function StartSale({
  pieces,
  missing,
  inquiry,
}: {
  pieces: PieceForSale[]
  /** What isn't set in Pricing yet. */
  missing: string[]
  inquiry: InquiryForSale | null
}) {
  const router = useRouter()
  const asked = pieces.find(({ id }) => id === inquiry?.artworkId)
  const [artworkId, setArtworkId] = useState(asked?.id ?? '')
  const [price, setPrice] = useState(shippingText(asked?.priceCents ?? null))
  const [buyer, setBuyer] = useState(() => ({
    ...buyerFormOf(
      inquiry ? { name: inquiry.name, email: inquiry.email, phone: inquiry.phone } : {},
    ),
    // Where the inquiry said it goes (UQ17): the city may be a postcode, to correct.
    country: inquiry?.deliveryCountry ?? '',
    city: inquiry?.deliveryCity ?? '',
  }))
  const [delivery, setDelivery] = useState<{
    method: DeliveryMethod
    riskNote: string
    shipping: string
  }>({ method: 'courier', riskNote: '', shipping: '' })
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    const priceCents = parsePriceCents(price)
    const shippingCents = parseShipping(delivery.shipping)
    if (!artworkId) return setError('Choose the piece.')
    if (priceCents === null) return setError(INVALID_PRICE)
    if (shippingCents === undefined) {
      return setError('Enter the shipping in euros, for example 43.50, or leave it empty.')
    }
    setBusy(true)
    setError(null)
    const res = await sendSale<{ id: string }>('', 'POST', {
      artworkId,
      ...(inquiry && { inquiryId: inquiry.id }),
      buyer: buyerBody(buyer),
      priceCents,
      shippingCents,
      deliveryMethod: delivery.method,
      riskNote: delivery.riskNote,
      paymentMethod,
    })
    if (!res.ok) {
      setBusy(false)
      setError(res.error)
      return
    }
    recountNavBadges()
    router.push(salePath(res.data.id))
  }

  return (
    <div className={detail.detail}>
      <AdminBreadcrumb
        items={[{ label: 'Unique pieces', href: UNIQUE_PIECES_PATH }, { label: 'Start a sale' }]}
      />
      <AdminPageHeader
        title="Start a sale"
        description="Once you’ve agreed with a buyer. The piece is reserved for them, and the price and the commission of this sale are fixed."
      />

      {missing.length > 0 && (
        <Callout
          tone="amber"
          title="Pricing isn’t complete."
          action={
            <Link className={detail.textLink} href="/admin/pricing">
              Open Pricing
            </Link>
          }
        >
          Still to set: {missing.join(', ')}.
        </Callout>
      )}
      {inquiry && !asked && (
        <Callout tone="amber" title="The piece they asked about isn’t available.">
          You can sell them another one.
        </Callout>
      )}

      <form
        className={`${detail.main} ${styles.form}`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void start()
        }}
      >
        <Panel title="The piece">
          {pieces.length === 0 ? (
            <p className={detail.panelText}>
              No original is approved and available now, so there is none to sell.
            </p>
          ) : (
            <div className={form.form}>
              <AdminSelect
                id="sale-piece"
                label="Original"
                size="form"
                value={artworkId}
                onChange={(id) => {
                  setArtworkId(id)
                  const piece = pieces.find((one) => one.id === id)
                  if (piece) setPrice(shippingText(piece.priceCents))
                }}
              >
                <option value="">Choose the piece</option>
                {pieces.map(({ id, title, artist, priceCents }) => (
                  <option key={id} value={id}>
                    {title}, {artist}
                    {priceCents !== null && ` · ${formatDisplayPrice(priceCents)}`}
                  </option>
                ))}
              </AdminSelect>
              <Field
                id="sale-price"
                label="Price agreed, in euros"
                inputMode="decimal"
                help="Before shipping and VAT. The gallery’s commission comes out of it."
                value={price}
                onChange={setPrice}
              />
            </div>
          )}
        </Panel>

        <Panel title="The buyer">
          <div className={form.form}>
            {inquiry?.message && <div className={styles.notes}>{inquiry.message}</div>}
            <BuyerFields buyer={buyer} onChange={setBuyer} />
          </div>
        </Panel>

        <Panel title="Delivery and payment">
          <div className={form.form}>
            <DeliveryFields
              {...delivery}
              onChange={(patch) => setDelivery((current) => ({ ...current, ...patch }))}
            />
            <AdminSelect
              id="sale-payment"
              label="The buyer pays by"
              size="form"
              value={paymentMethod}
              onChange={(value) => isPaymentMethod(value) && setPaymentMethod(value)}
            >
              {Object.entries(PAYMENT_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </AdminSelect>
          </div>
        </Panel>

        {error && (
          <p role="alert" className={detail.error}>
            {error}
          </p>
        )}
        <div className={detail.panelActions}>
          <Button
            type="submit"
            variant="primary"
            font="dashboard"
            disabled={busy || pieces.length === 0}
            label={busy ? 'Starting…' : 'Start the sale'}
          />
          <Button variant="secondary" font="dashboard" href={UNIQUE_PIECES_PATH} label="Cancel" />
        </div>
      </form>
    </div>
  )
}
