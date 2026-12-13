/**
 * Is a work on sale, and is a limited size on sale (docs/price-lock/README.md, "On sale")? The one
 * place every price, edition-type and delete check asks. Pure: no session, no database, so the
 * editor's read-only fields and the routes judge alike.
 *
 *  - The WORK is on sale while `editionLocked`: an open edition from Ready to sell, a limited one
 *    from its first published size (the publish, block and unblock routes keep the flag in step).
 *    The admin's Unblock (`unblock-edition`) takes it off: from then its artist may change it, or
 *    delete it (P4), until it goes on sale again.
 *  - A limited SIZE is on sale while published and not unblocked by the admin (`blocked`): its
 *    size, copies and price are final for everyone but the admin. A size the admin unblocked is
 *    paused from sale and open to fixing, as before.
 */

export const isOnSale = (artwork: { editionLocked?: boolean | null }): boolean =>
  artwork.editionLocked === true

export const isSizeOnSale = (variant: {
  published?: boolean | null
  blocked?: boolean | null
}): boolean => variant.published === true && variant.blocked !== false

/** From this many euros per print, the artist's Start selling dialog asks to check the zeros (P2). */
export const PRICE_CHECK_THRESHOLD_EUR = 1000

/** The refusals (P1, P4): the artist reads them if the editor's read-only fields are bypassed. */
export const ON_SALE_MESSAGES = {
  price:
    "This work is on sale, so only The Art Room can change its price. Ask us from the artwork's Sales section.",
  editionType:
    "This work is on sale, so only The Art Room can switch it between open and limited. Ask us from the artwork's Sales section.",
  limitedSize: 'This size is on sale. Its size, copies and price are final.',
  limitedWork: 'This limited edition is on sale, so only The Art Room can change it.',
  delete: 'This work is on sale, so only The Art Room can delete it.',
  // docs/unique-sales UQ4, the original.
  originalPrice: 'This piece is on sale, so only The Art Room can change its price.',
  originalOff: 'This piece is on sale, so only The Art Room can take it off sale.',
} as const

/** "€1,250.00" (the audit log's amounts; null: no price). */
export const formatEuros = (cents: number | null | undefined): string =>
  typeof cents === 'number'
    ? `€${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'no price'

/** "80", "80.50", "1,250": an artist's amount in the studio's words (P2's dialog, P3's request). */
export const euroAmount = (euros: number): string =>
  euros.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(euros) ? 0 : 2,
    maximumFractionDigits: 2,
  })
