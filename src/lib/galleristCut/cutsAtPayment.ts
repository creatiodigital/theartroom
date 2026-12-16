import type prisma from '@/lib/prisma'

import { cutFor, type CutStamp } from './cutMath'

/** The app's client or a transaction of it (both have `user`). */
type Db = Pick<typeof prisma, 'user'>

/**
 * The cut each sold line stores when the buyer pays (docs/gallerist-cut GC1, decision 9): read in
 * the same transaction that writes the lines (createPrintOrderFromCart) or right before the single
 * print's order is written, from the artist's gallerist and cut AT THAT MOMENT. Never recomputed:
 * changing a % or moving the artist later never changes a sale already paid.
 */
export async function cutsAtPayment(
  db: Db,
  lines: { artistUserId: string; galleryCents: number }[],
): Promise<CutStamp[]> {
  const ids = [...new Set(lines.map((l) => l.artistUserId))]
  const artists = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          galleristCutPct: true,
          managedBy: { select: { id: true, galleristStatus: true, galleristCutEnabled: true } },
        },
      })
    : []
  const byId = new Map(artists.map((a) => [a.id, a]))
  return lines.map((line) => cutFor(byId.get(line.artistUserId), line.galleryCents))
}

/**
 * The same for an original (docs/unique-sales UQ9): the gallerist managing the artist when the buyer
 * pays, at their cut on ORIGINALS then, set apart from the one on prints. Stored on the sale.
 */
export async function originalsCutAtPayment(
  db: Db,
  artistUserId: string,
  galleryCents: number,
): Promise<CutStamp> {
  const artist = await db.user.findUnique({
    where: { id: artistUserId },
    select: {
      id: true,
      galleristOriginalsCutPct: true,
      managedBy: { select: { id: true, galleristStatus: true, galleristCutEnabled: true } },
    },
  })
  return cutFor(
    artist && { ...artist, galleristCutPct: artist.galleristOriginalsCutPct },
    galleryCents,
  )
}
