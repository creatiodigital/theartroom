import { printsLabel } from '@/lib/artistSales/salesView'

/**
 * How much was sold, prints and originals apart (docs/unique-sales UQ13): an original is never counted
 * as a print. Pure and client-safe.
 */
export type SoldCount = { prints: number; originals: number }

const originalsLabel = (n: number) => (n === 1 ? '1 original' : `${n} originals`)

/** "3 prints", "1 original", "3 prints and 1 original". */
export const soldLabel = ({ prints, originals }: SoldCount): string =>
  originals === 0
    ? printsLabel(prints)
    : prints === 0
      ? originalsLabel(originals)
      : `${printsLabel(prints)} and ${originalsLabel(originals)}`

/** Under a "Prints" heading: "3", "0 + 1 original". */
export const soldNumber = ({ prints, originals }: SoldCount): string =>
  originals === 0 ? String(prints) : `${prints} + ${originalsLabel(originals)}`
