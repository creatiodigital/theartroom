'use client'

import { createContext, useContext, type ReactNode } from 'react'

/** Off outside the provider: a part that can't tell never shows an original. */
const OriginalsOnSaleContext = createContext(false)

/**
 * Whether originals are on sale to buyers (docs/unique-sales UQ16), read once per page by the root
 * layout (`originalsOnSale`), for the parts of every page that link to them: the menu and the footer.
 */
export function OriginalsOnSaleProvider({
  onSale,
  children,
}: {
  onSale: boolean
  children: ReactNode
}) {
  return (
    <OriginalsOnSaleContext.Provider value={onSale}>{children}</OriginalsOnSaleContext.Provider>
  )
}

export const useOriginalsOnSale = (): boolean => useContext(OriginalsOnSaleContext)
