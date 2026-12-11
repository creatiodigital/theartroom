import { createHash } from 'node:crypto'

/**
 * The order of the site's exhibitions (docs/exhibition-order): the featured ones in the owner's
 * order, then the other current ones shuffled once a day, then the past ones, newest first. The
 * same for every visitor all day, on the home page and the Exhibitions page.
 */

type Orderable = {
  id: string
  status: string
  featuredOrder: number | null
  createdAt: Date
}

/** Today in the gallery's city: "2026-12-11". The shuffle changes at its midnight. */
const galleryDay = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now)

export function publicOrder<T extends Orderable>(exhibitions: T[], now = new Date()): T[] {
  const day = galleryDay(now)
  const draw = (id: string) => createHash('sha256').update(`${day}:${id}`).digest('hex')

  const current = exhibitions.filter((e) => e.status !== 'past')
  const featured = current
    .filter((e) => e.featuredOrder !== null)
    .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0) || (a.id < b.id ? -1 : 1))
  const others = current
    .filter((e) => e.featuredOrder === null)
    .map((e) => ({ e, drawn: draw(e.id) }))
    .sort((a, b) => (a.drawn < b.drawn ? -1 : 1))
    .map(({ e }) => e)
  const past = exhibitions
    .filter((e) => e.status === 'past')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

  return [...featured, ...others, ...past]
}
