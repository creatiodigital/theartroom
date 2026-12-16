import type { Prisma } from '@/generated/prisma'

import { formatCutPct } from './cutMath'

/**
 * The cut history (docs/gallerist-cut GC1/GC2, `GalleristCutChange`): every change of an artist's
 * cut, and every assignment, move or removal, which resets it to "no cut set" (decision 11: the
 * cut for an artist starts at no cut set each time they get a gallerist). Prints and originals each
 * have their cut and their rows (`kind`, docs/unique-sales UQ2). Server only.
 */

type Person = { id: string; name: string }
type Gallerist = { id: string; name: string; lastName: string } | null

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

/** The fields an assignment, move or removal writes on the artists it moves. */
export const cutResetData = (now: Date, by: Person) => ({
  galleristCutPct: null,
  galleristCutChangedAt: now,
  galleristCutChangedById: by.id,
  galleristOriginalsCutPct: null,
  galleristOriginalsCutChangedAt: now,
  galleristOriginalsCutChangedById: by.id,
})

type ArtistCuts = { galleristCutPct: number | null; galleristOriginalsCutPct: number | null }

/**
 * Two history rows per moved artist, for prints and for originals: from now on, this gallerist (or
 * none) and no cut set.
 */
export function cutResetRows(
  artists: ({ id: string } & ArtistCuts)[],
  gallerist: Gallerist,
  by: Person,
  now: Date,
): Prisma.GalleristCutChangeCreateManyInput[] {
  return artists.flatMap((artist) => {
    const row = {
      artistId: artist.id,
      at: now,
      galleristId: gallerist?.id ?? null,
      galleristName: gallerist ? fullName(gallerist) : null,
      newPct: null,
      byId: by.id,
      byName: by.name,
    }
    return [
      { ...row, kind: 'prints', oldPct: artist.galleristCutPct },
      { ...row, kind: 'originals', oldPct: artist.galleristOriginalsCutPct },
    ]
  })
}

/** The audit details of a move that resets an artist's cuts: only the ones that were set. */
export const cutResetDetails = (artist: ArtistCuts) => ({
  ...(artist.galleristCutPct !== null && { cut: cutChangeText(artist.galleristCutPct, null) }),
  ...(artist.galleristOriginalsCutPct !== null && {
    originalsCut: cutChangeText(artist.galleristOriginalsCutPct, null),
  }),
})

/** The audit log's words for a cut going from one value to another: "20% → no cut set". */
export const cutChangeText = (from: number | null, to: number | null) =>
  `${from === null ? 'no cut set' : formatCutPct(from)} → ${to === null ? 'no cut set' : formatCutPct(to)}`
