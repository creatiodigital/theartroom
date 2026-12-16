import type { CertificateData } from './documents/CertificateDocument'
import type { ThankYouLetterData } from './documents/ThankYouLetterDocument'
import type { PieceSnapshot } from './saleStart'
import { documentLabel, type MadeKind } from './saleView'

/**
 * What the certificate of authenticity and the thank-you letter say (docs/unique-sales UQ20), from the
 * sale as it was frozen. The certificate knows nothing of the buyer or the price; the letter knows
 * the buyer's first name only. Pure, no PDF code: the tests read it.
 */

type Sold = { ref: string; piece: unknown; paidAt: Date | null }

const pieceOf = (sale: Sold) => sale.piece as Partial<PieceSnapshot>

/** "Clara" of "Clara Weber"; none when there's nothing to go on. */
export const firstNameOf = (buyerName: string): string | null =>
  buyerName.trim().split(/\s+/)[0] || null

export function certificateDataOf(sale: Sold, image: Buffer | null): CertificateData {
  const piece = pieceOf(sale)
  return {
    title: piece.title ?? '',
    artistName: piece.artistName ?? '',
    year: piece.year ?? null,
    medium: piece.medium ?? null,
    heightCm: piece.heightCm ?? null,
    widthCm: piece.widthCm ?? null,
    depthCm: piece.depthCm ?? null,
    ref: sale.ref,
    soldOn: sale.paidAt ?? new Date(),
    image,
  }
}

export function letterDataOf(sale: Sold & { buyerName: string }): ThankYouLetterData {
  const piece = pieceOf(sale)
  return {
    title: piece.title ?? '',
    artistName: piece.artistName ?? '',
    buyerFirstName: firstNameOf(sale.buyerName),
    date: sale.paidAt ?? new Date(),
  }
}

/** "Certificate of authenticity, UP-0042.pdf" */
export const madeDocumentName = (kind: MadeKind, ref: string) =>
  `${documentLabel(kind)}, ${ref}.pdf`
