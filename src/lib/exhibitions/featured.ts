import prisma from '@/lib/prisma'

/**
 * The exhibitions featured on the site, in the owner's order (docs/exhibition-order EO1):
 * `featuredOrder` 1, 2, 3… with no gaps. Written as SQL, so featuring an exhibition doesn't count
 * as an edit of it (`updatedAt`).
 */

type Db = Pick<typeof prisma, '$executeRaw'>

/** Two admins at once: the second one waits, so no place is given twice. */
const oneAtATime = (tx: Db) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('exhibition-featured-order'))`

/** The places are 1, 2, 3… again, after one left the list. */
export const closeFeaturedGaps = (tx: Db = prisma) => tx.$executeRaw`
  UPDATE "Exhibition" AS e
  SET "featuredOrder" = r.place
  FROM (
    SELECT "id", (row_number() OVER (ORDER BY "featuredOrder", "id"))::int AS place
    FROM "Exhibition" WHERE "featuredOrder" IS NOT NULL
  ) AS r
  WHERE e."id" = r."id" AND e."featuredOrder" <> r.place
`

/** At the end of the list. False when it isn't a published, current exhibition. */
export function featureExhibition(id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await oneAtATime(tx)
    await tx.$executeRaw`
      UPDATE "Exhibition"
      SET "featuredOrder" = COALESCE((SELECT MAX("featuredOrder") FROM "Exhibition"), 0) + 1
      WHERE "id" = ${id} AND "published" AND "status" = 'current' AND "featuredOrder" IS NULL
    `
    const now = await tx.exhibition.findUnique({ where: { id }, select: { featuredOrder: true } })
    return !!now && now.featuredOrder !== null
  })
}

export function unfeatureExhibition(id: string): Promise<void> {
  return prisma.$transaction(async (tx) => {
    await oneAtATime(tx)
    await tx.$executeRaw`UPDATE "Exhibition" SET "featuredOrder" = NULL WHERE "id" = ${id}`
    await closeFeaturedGaps(tx)
  })
}

/** The whole list, reordered. False when it isn't the list as it stands (another admin's change). */
export function orderFeatured(ids: string[]): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await oneAtATime(tx)
    const featured = await tx.exhibition.findMany({
      where: { featuredOrder: { not: null } },
      select: { id: true },
    })
    const known = new Set(featured.map((e) => e.id))
    const same = new Set(ids).size === known.size && ids.every((id) => known.has(id))
    if (!same || ids.length !== known.size) return false
    await tx.$executeRaw`
      UPDATE "Exhibition" AS e
      SET "featuredOrder" = list.place::int
      FROM unnest(${ids}::text[]) WITH ORDINALITY AS list("id", place)
      WHERE e."id" = list."id"
    `
    return true
  })
}
