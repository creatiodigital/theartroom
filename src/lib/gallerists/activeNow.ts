import prisma from '@/lib/prisma'

import { LOCK_EXPIRY_MINUTES, ONLINE_MINUTES, RECENT_MINUTES, type LockRecordType } from './locks'
import { roleOf } from './permissions'

/**
 * The admin dashboard's Active now (docs/gallerists G3, lock-states.dc.html §6): who had a
 * signed-in page open lately, and what they're editing. Server only; GET /api/admin/active-now.
 */

export type ActiveRecord = {
  recordType: LockRecordType
  recordId: string
  label: string
  since: string
  asName: string | null
  /** Where the admin edits it after a takeover; null for a profile (edited as the artist). */
  href: string | null
}

export type ActivePerson = {
  id: string
  name: string
  role: 'admin' | 'gallerist' | 'artist'
  lastSeenAt: string
  /** A heartbeat in the last ONLINE_MINUTES. */
  online: boolean
  editing: ActiveRecord[]
}

export type ActiveNow = { people: ActivePerson[]; onlineCount: number }

const editorHref = (type: LockRecordType, id: string): string | null =>
  type === 'exhibition'
    ? `/dashboard/exhibitions/${id}/settings`
    : type === 'artwork'
      ? `/dashboard/artworks/${id}/edit`
      : null

/** Everyone but `viewerId` seen in the last RECENT_MINUTES, online first, then most recent. */
export async function loadActiveNow(viewerId: string): Promise<ActiveNow> {
  const now = Date.now()
  const recent = new Date(now - RECENT_MINUTES * 60_000)
  const onlineSince = now - ONLINE_MINUTES * 60_000

  const [users, locks] = await Promise.all([
    prisma.user.findMany({
      where: { lastSeenAt: { gte: recent }, id: { not: viewerId } },
      select: {
        id: true,
        name: true,
        lastName: true,
        userType: true,
        galleristStatus: true,
        lastSeenAt: true,
      },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
    }),
    prisma.editLock.findMany({
      where: {
        heartbeatAt: { gte: new Date(now - LOCK_EXPIRY_MINUTES * 60_000) },
        holderId: { not: viewerId },
      },
      orderBy: { acquiredAt: 'asc' },
    }),
  ])

  // The records' names as they are now.
  const idsOf = (type: LockRecordType) =>
    locks.filter((l) => l.recordType === type).map((l) => l.recordId)
  const [exhibitions, artworks, artists] = await Promise.all([
    prisma.exhibition.findMany({
      where: { id: { in: idsOf('exhibition') } },
      select: { id: true, mainTitle: true },
    }),
    prisma.artwork.findMany({
      where: { id: { in: idsOf('artwork') } },
      select: { id: true, title: true, name: true },
    }),
    prisma.user.findMany({
      where: { id: { in: idsOf('artist') } },
      select: { id: true, name: true, lastName: true },
    }),
  ])
  const labels = new Map<string, string>([
    ...exhibitions.map((e) => [`exhibition:${e.id}`, e.mainTitle] as const),
    ...artworks.map((a) => [`artwork:${a.id}`, a.title || a.name] as const),
    ...artists.map((a) => [`artist:${a.id}`, `${a.name} ${a.lastName}`.trim()] as const),
  ])

  const people: ActivePerson[] = users.map((u) => {
    const seen = u.lastSeenAt as Date
    const editing = locks
      .filter((l) => l.holderId === u.id)
      .flatMap((l) => {
        const type = l.recordType as LockRecordType
        const label = labels.get(`${type}:${l.recordId}`)
        if (!label) return []
        return [
          {
            recordType: type,
            recordId: l.recordId,
            label,
            since: l.acquiredAt.toISOString(),
            asName: l.asUserName,
            href: editorHref(type, l.recordId),
          },
        ]
      })
    return {
      id: u.id,
      name: `${u.name} ${u.lastName}`.trim(),
      role: roleOf(u),
      lastSeenAt: seen.toISOString(),
      online: seen.getTime() >= onlineSince,
      editing,
    }
  })
  people.sort((a, b) => Number(b.online) - Number(a.online))
  return { people, onlineCount: people.filter((p) => p.online).length }
}
