'use client'

import Link from 'next/link'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { Callout } from '@/components/admin/ui/Callout'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { shortDay } from '@/lib/gallerists/stageLine'
import type { PieceToApprove } from '@/lib/uniqueSales/approvalView'
import { UNIQUE_PIECES_PATH } from '@/lib/uniqueSales/saleView'

import styles from './UniquePieces.module.scss'

/** Unique pieces › To approve: the originals sent for approval, the longest waiting first. */
export function ToApprove({ pieces }: { pieces: PieceToApprove[] }) {
  return (
    <ListPanel
      label="To approve"
      count={
        pieces.length > 0
          ? `${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'} to approve`
          : undefined
      }
    >
      {pieces.length === 0 ? (
        <EmptyState
          title="Nothing to approve"
          text="When an artist or a gallerist sends an original for approval, it appears here."
        />
      ) : (
        <DataTable className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Sent</th>
              <th scope="col">Artwork</th>
              <th scope="col">Artist</th>
              <th scope="col" className={styles.number}>
                Price
              </th>
              <th scope="col">
                <span className="sr-only">Next step</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pieces.map((piece) => (
              <tr key={piece.id} className={styles.row}>
                <td className={styles.sent}>{piece.submittedAt && shortDay(piece.submittedAt)}</td>
                <td className={styles.artwork}>
                  <span className={styles.artworkLine}>
                    {piece.imageUrl ? (
                      <img src={piece.imageUrl} alt="" loading="lazy" className={styles.thumb} />
                    ) : (
                      <span className={styles.thumb} />
                    )}
                    <strong>{piece.title}</strong>
                  </span>
                </td>
                <td className={styles.artist}>
                  {piece.artist}
                  {piece.gallerist && (
                    <span className={styles.second}>Managed by {piece.gallerist}</span>
                  )}
                </td>
                <td className={styles.number}>
                  {piece.priceCents === null ? 'No price' : formatDisplayPrice(piece.priceCents)}
                </td>
                <td className={styles.next}>
                  <Button
                    variant="primary"
                    font="dashboard"
                    href={`${UNIQUE_PIECES_PATH}/${piece.id}`}
                    label="Review"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </ListPanel>
  )
}

/** Approving needs a rate: the gallery never assumes one (UQ2). */
export function CommissionNotSet() {
  return (
    <Callout
      tone="amber"
      title="The commission on originals isn’t set yet."
      action={
        <Link className={detail.textLink} href="/admin/pricing">
          Set it in Pricing
        </Link>
      }
    >
      A piece can’t be approved without it, unless it has a rate of its own.
    </Callout>
  )
}
