'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { ProgressSteps } from '@/components/admin/ui/ProgressSteps'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { shortDay } from '@/lib/gallerists/stageLine'
import { getCountryName } from '@/lib/print-providers/dialCodes'
import { PHASE_LABELS, PHASE_TONES } from '@/lib/uniqueSales/sale'
import {
  saleSteps,
  SOURCE_LABELS,
  UNIQUE_PIECES_PATH,
  type SaleView,
} from '@/lib/uniqueSales/saleView'

import { ArtistSharePanel } from './ArtistSharePanel'
import { DeliveryPanel, InsurancePanel } from './DeliveryPanel'
import { DocumentsPanel } from './DocumentsPanel'
import { NextStep } from './NextStep'
import { PaymentPanel } from './PaymentPanel'
import {
  ArtistPanel,
  BuyerPanel,
  MoneyPanel,
  PackingPanel,
  PiecePanel,
  TimelinePanel,
} from './SalePanels'
import { sendSale, type ChangeSale } from './saleApi'

/**
 * One sale of an original, from the offer to the artist's payout (docs/unique-sales UQ11,
 * AdminSaleRecord.dc.html), laid out as an order's page. Every admin reads it; only the super admin's
 * page has buttons. What each stage needs is the server's rule, said here as it would answer.
 */
export function SaleRecord({ sale }: { sale: SaleView }) {
  const router = useRouter()
  const [done, setDone] = useState<string | null>(null)

  const change: ChangeSale = async (message, method, body, path = '') => {
    setDone(null)
    const res = await sendSale(`/${sale.id}${path}`, method, body)
    if (!res.ok) return res.error
    setDone(message)
    router.refresh()
    return null
  }

  const { buyer } = sale
  const buyerPlace = buyer.address?.city ?? (buyer.country ? getCountryName(buyer.country) : null)
  const paid = sale.facts.paidAt !== null
  const courier = sale.facts.deliveryMethod === 'courier'

  return (
    <div className={detail.detail}>
      <AdminBreadcrumb
        items={[{ label: 'Unique pieces', href: UNIQUE_PIECES_PATH }, { label: sale.ref }]}
      />

      <header className={detail.header}>
        {sale.piece.imageUrl && <img src={sale.piece.imageUrl} alt="" className={detail.thumb} />}
        <div className={detail.headerText}>
          <div className={detail.titleRow}>
            <h1 className={detail.title}>
              <span className={detail.titleRef}>{sale.ref}</span>
            </h1>
            <StatusPill label={PHASE_LABELS[sale.phase]} tone={PHASE_TONES[sale.phase]} />
            <StatusPill label={SOURCE_LABELS[sale.source]} tone="gray" shape="tag" />
          </div>
          <p className={detail.headerMeta}>
            <strong>{sale.title}</strong>, {sale.artist} · {buyer.name}
            {buyerPlace && `, ${buyerPlace}`} · started {shortDay(sale.createdAt)}
          </p>
        </div>
      </header>

      {done && (
        <FeedbackBar tone="success" onDismiss={() => setDone(null)}>
          {done}
        </FeedbackBar>
      )}

      <div className={detail.progressPanel}>
        <ProgressSteps
          label="Progress"
          steps={saleSteps(sale)}
          end={sale.phase === 'released' ? PHASE_LABELS.released : undefined}
        />
        <NextStep sale={sale} change={change} />
      </div>

      <div className={detail.columns}>
        <div className={detail.main}>
          {(sale.status === 'delivered' || sale.status === 'artist_paid') && (
            <ArtistSharePanel sale={sale} change={change} />
          )}
          {!paid && <PaymentPanel sale={sale} change={change} />}
          <DeliveryPanel key={`delivery-${sale.status}`} sale={sale} change={change} />
          {paid && <PackingPanel sale={sale} />}
          {courier && <InsurancePanel sale={sale} change={change} />}
          <DocumentsPanel sale={sale} change={change} />
          {paid && <PaymentPanel sale={sale} change={change} />}
          <TimelinePanel sale={sale} change={change} />
        </div>
        <div className={detail.side}>
          <MoneyPanel sale={sale} />
          <BuyerPanel sale={sale} change={change} />
          <ArtistPanel sale={sale} />
          <PiecePanel sale={sale} />
        </div>
      </div>
    </div>
  )
}
