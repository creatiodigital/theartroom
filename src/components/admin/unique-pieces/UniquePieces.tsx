'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { StageTabs } from '@/components/admin/ui/StageTabs'
import { Button } from '@/components/ui/Button'
import type { PieceToApprove } from '@/lib/uniqueSales/approvalView'
import { FINISHED_STATUSES, SALE_TABS, tabOf, type SaleTab } from '@/lib/uniqueSales/sale'
import { salePath, UNIQUE_PIECES_PATH, type SaleRow } from '@/lib/uniqueSales/saleView'

import { SalesTable } from './SalesTable'
import { CommissionNotSet, ToApprove } from './ToApprove'

import styles from './UniquePieces.module.scss'

const TO_APPROVE = 'to-approve'
export type UniquePiecesTab = typeof TO_APPROVE | SaleTab

const isOpen = (sale: SaleRow) => !(FINISHED_STATUSES as readonly string[]).includes(sale.phase)
const inTab = (sale: SaleRow, tab: SaleTab) =>
  tab === 'open' ? isOpen(sale) : tabOf(sale.phase) === tab

/** What waits for the gallery today: an offer that ended, or an artist to pay. */
function Waiting({ sales }: { sales: SaleRow[] }) {
  const ended = sales.filter(({ alert }) => alert === 'offer-ended')
  const toPay = sales.filter(({ alert }) => alert === 'pay-artist')
  const [sale] = ended.length > 0 ? ended : toPay
  if (!sale) return null
  const others = (ended.length > 0 ? ended : toPay).length - 1
  const more = others > 0 ? ` ${others} more ${others === 1 ? 'waits' : 'wait'} for the same.` : ''
  return ended.length > 0 ? (
    <Callout
      tone="amber"
      title={`The offer of ${sale.ref} ended.`}
      action={
        <Link className={detail.textLink} href={salePath(sale.id)}>
          Open {sale.ref}
        </Link>
      }
    >
      {sale.buyerName} hasn’t paid. The piece is released by itself within a day: if their money is
      on its way, give them more time now.{more}
    </Callout>
  ) : (
    <Callout
      tone="amber"
      title={`${sale.artist} can be paid for ${sale.ref}.`}
      action={
        <Link className={detail.textLink} href={salePath(sale.id)}>
          Open {sale.ref}
        </Link>
      }
    >
      The return window closed and their invoice is in.{more}
    </Callout>
  )
}

/**
 * Admin › Sales › Unique pieces (docs/unique-sales UQ10, AdminUniqueSales.dc.html): the originals
 * waiting for approval, and each sale by its stage. The stage is in the address, so a link or Back
 * finds it again.
 */
export function UniquePieces({
  pieces,
  sales,
  tab,
  commissionSet,
  canManage,
  onSale,
}: {
  pieces: PieceToApprove[]
  sales: SaleRow[]
  tab: UniquePiecesTab
  /** The general commission on originals. Without it, only a piece with its own rate can be approved. */
  commissionSet: boolean
  canManage: boolean
  /** The launch switch (UQ16): off, buyers see none of these. */
  onSale: boolean
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Sales"
        title="Unique pieces"
        description="Every original: pieces waiting for approval, and each sale from the offer to the artist’s payout. Only the super admin changes them."
        actions={
          canManage && (
            <Button
              variant="primary"
              font="dashboard"
              href={`${UNIQUE_PIECES_PATH}/sales/new`}
              label="Start a sale"
            />
          )
        }
      />

      {!onSale && (
        <Callout
          tone="info"
          title="Originals are off for buyers."
          action={
            <Link className={detail.textLink} href="/admin/pricing#originals-on-sale">
              Turn them on
            </Link>
          }
        >
          Artists and gallerists prepare their pieces and you approve them as usual. Buyers see none
          until originals are on sale, in Pricing.
        </Callout>
      )}

      <StageTabs
        label="Unique pieces"
        groups={[
          {
            label: 'Unique pieces',
            tabs: [
              { id: TO_APPROVE, label: 'To approve', count: pieces.length, countTone: 'red' },
              ...SALE_TABS.map(({ id, label }) => ({
                id,
                label,
                count: sales.filter((sale) => inTab(sale, id)).length,
                countTone: id === 'artist-to-pay' ? ('amber' as const) : undefined,
              })),
            ],
          },
        ]}
        // A search looks in every sale, whatever its stage.
        selected={searching ? null : tab}
        onSelect={(id) => {
          setQuery('')
          router.replace(`${UNIQUE_PIECES_PATH}?tab=${id}`, { scroll: false })
        }}
      />

      {tab === TO_APPROVE ? (
        <>
          {!commissionSet && <CommissionNotSet />}
          <ToApprove pieces={pieces} />
        </>
      ) : (
        <>
          <Waiting sales={sales} />
          <SalesTable
            sales={searching ? sales : sales.filter((sale) => inTab(sale, tab))}
            label={SALE_TABS.find(({ id }) => id === tab)?.label ?? ''}
            query={query}
            onQuery={setQuery}
          />
        </>
      )}
    </div>
  )
}
