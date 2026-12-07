import type { Prisma } from '@/generated/prisma'

import { formatCutPct } from './cutMath'

/**
 * The cut history (docs/gallerist-cut GC1/GC2, `GalleristCutChange`): every change of an artist's
 * cut, and every assignment, move or removal, which resets it to "no cut set" (decision 11: the
 * cut for an artist starts at no cut set each time they get a gallerist). Server only.
 */

type Person = { id: string; name: string }
type Gallerist = { id: string; name: string; lastName: string } | null

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

/** The fields an assignment, move or removal writes on the artists it moves. */
export const cutResetData = (now: Date, by: Person) => ({
  galleristCutPct: null,
  galleristCutChangedAt: now,
  galleristCutChangedById: by.id,
})

/** One history row per moved artist: from now on, this gallerist (or none) and no cut set. */
export function cutResetRows(
  artists: { id: string; galleristCutPct: number | null }[],
  gallerist: Gallerist,
  by: Person,
  now: Date,
): Prisma.GalleristCutChangeCreateManyInput[] {
  return artists.map((artist) => ({
    artistId: artist.id,
    at: now,
    galleristId: gallerist?.id ?? null,
    galleristName: gallerist ? fullName(gallerist) : null,
    oldPct: artist.galleristCutPct,
    newPct: null,
    byId: by.id,
    byName: by.name,
  }))
}

/** The audit log's words for a cut going from one value to another: "20% → no cut set". */
export const cutChangeText = (from: number | null, to: number | null) =>
  `${from === null ? 'no cut set' : formatCutPct(from)} → ${to === null ? 'no cut set' : formatCutPct(to)}`
