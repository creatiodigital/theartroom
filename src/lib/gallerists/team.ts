import prisma from '@/lib/prisma'

import { loadActiveNow } from './activeNow'
import { actionLabel, recordText } from './auditFormat'
import { NEW_ASSIGNMENT_DAYS } from './permissions'
import { adminStageLine } from './stageLine'
import {
  displayStage,
  isReadyStage,
  type DisplayStage,
  type Stage,
  type StageEventKind,
} from './stages'

/**
 * What Admin › Team › Gallerists shows (docs/gallerists G6, admin-gallerists,
 * admin-gallerist-detail): the gallerists with their artists, exhibitions in progress and
 * presence; one gallerist's artists, exhibitions and recent activity; the pickers' choices.
 * Server only.
 */

export type GalleristStatus = 'active' | 'invited' | 'deactivated'

export type GalleristRow = {
  id: string
  name: string
  email: string | null
  status: GalleristStatus
  /** When the status last changed: "Invite sent 29 Nov", "Deactivated 3 Nov". */
  statusAt: string | null
  artists: number
  /** Their names (Deactivate names them). */
  artistNames: string[]
  /** Their artists' exhibitions not on the site as they are, and how many are marked ready. */
  inProgress: { total: number; ready: number }
  lastSeenAt: string | null
  online: boolean
  /** What she's editing right now, if anything. */
  editing: { label: string; href: string | null } | null
  /** Gets a cut of the gallery commission (docs/gallerist-cut, the cut switch). */
  cutEnabled: boolean
}

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

const STATUS_ORDER: Record<GalleristStatus, number> = { active: 0, invited: 1, deactivated: 2 }

type ExhibitionStageRow = {
  stage: string
  published: boolean
  user: { id: string; managedById: string | null }
}

/** Her exhibitions in progress: her artists' and her own, not on the site as they are. */
function progressOf(galleristId: string, exhibitions: ExhibitionStageRow[]) {
  const hers = exhibitions.filter(
    (e) => e.user.managedById === galleristId || e.user.id === galleristId,
  )
  const open = hers.filter((e) => displayStage(e) !== 'published')
  return { total: open.length, ready: open.filter((e) => isReadyStage(e.stage)).length }
}

export async function loadGallerists(viewerId: string): Promise<{
  rows: GalleristRow[]
  onlineCount: number
}> {
  const gallerists = await prisma.user.findMany({
    where: { galleristStatus: { not: null } },
    select: {
      id: true,
      name: true,
      lastName: true,
      email: true,
      galleristStatus: true,
      galleristStatusAt: true,
      galleristCutEnabled: true,
      lastSeenAt: true,
      managedArtists: {
        orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
        select: { name: true, lastName: true },
      },
    },
  })
  const ids = gallerists.map((g) => g.id)
  const [exhibitions, active] = await Promise.all([
    prisma.exhibition.findMany({
      where: { OR: [{ user: { managedById: { in: ids } } }, { userId: { in: ids } }] },
      select: { stage: true, published: true, user: { select: { id: true, managedById: true } } },
    }),
    loadActiveNow(viewerId),
  ])
  const presence = new Map(active.people.map((p) => [p.id, p]))

  const rows = gallerists
    .map((g): GalleristRow => {
      const seen = presence.get(g.id)
      const editing = seen?.editing[0]
      return {
        id: g.id,
        name: fullName(g),
        email: g.email,
        status: g.galleristStatus as GalleristStatus,
        statusAt: g.galleristStatusAt?.toISOString() ?? null,
        artists: g.managedArtists.length,
        artistNames: g.managedArtists.map(fullName),
        inProgress: progressOf(g.id, exhibitions),
        lastSeenAt: g.lastSeenAt?.toISOString() ?? null,
        online: seen?.online ?? false,
        editing: editing ? { label: editing.label, href: editing.href } : null,
        cutEnabled: g.galleristCutEnabled,
      }
    })
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        Number(b.online) - Number(a.online) ||
        a.name.localeCompare(b.name),
    )
  return {
    rows,
    onlineCount: rows.filter((r) => r.status === 'active' && r.online).length,
  }
}

export type GalleristDetail = GalleristRow & {
  firstName: string
  since: string | null
  /** Her own account, when it's an artist's too (published, or with artworks or exhibitions). */
  ownArtist: { handler: string; published: boolean } | null
  managedArtists: {
    id: string
    name: string
    artworks: number
    exhibitions: number
    /** Assigned by the admin in the last NEW_ASSIGNMENT_DAYS: the "New" tag here. */
    isNew: boolean
  }[]
  exhibitions: {
    id: string
    title: string
    artistName: string
    display: DisplayStage
    line: string
  }[]
  activity: { at: string; action: string; record: string }[]
}

export async function loadGalleristDetail(
  viewerId: string,
  galleristId: string,
): Promise<GalleristDetail | null> {
  const { rows } = await loadGallerists(viewerId)
  const row = rows.find((r) => r.id === galleristId)
  if (!row) return null

  const [person, artists, exhibitions, events] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: galleristId },
      select: {
        name: true,
        galleristSince: true,
        handler: true,
        published: true,
        _count: { select: { artworks: true, exhibitions: true } },
      },
    }),
    prisma.user.findMany({
      where: { managedById: galleristId },
      orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
      select: {
        id: true,
        name: true,
        lastName: true,
        managedSince: true,
        managedAssignedById: true,
        _count: { select: { artworks: true, exhibitions: true } },
      },
    }),
    prisma.exhibition.findMany({
      where: { user: { managedById: galleristId } },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        mainTitle: true,
        stage: true,
        stageChangedAt: true,
        published: true,
        publishedAt: true,
        updatedAt: true,
        user: { select: { name: true, lastName: true } },
        stageEvents: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { kind: true, byName: true, byRole: true, createdAt: true, note: true },
        },
      },
    }),
    prisma.auditEvent.findMany({
      where: { actorId: galleristId },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { action: true, recordType: true, recordLabel: true, details: true, createdAt: true },
    }),
  ])

  const newSince = Date.now() - NEW_ASSIGNMENT_DAYS * 24 * 60 * 60 * 1000
  const now = new Date()
  return {
    ...row,
    firstName: person.name,
    since: person.galleristSince?.toISOString() ?? null,
    ownArtist:
      person.published || person._count.artworks > 0 || person._count.exhibitions > 0
        ? { handler: person.handler, published: person.published }
        : null,
    managedArtists: artists.map((a) => ({
      id: a.id,
      name: fullName(a),
      artworks: a._count.artworks,
      exhibitions: a._count.exhibitions,
      isNew:
        !!a.managedSince &&
        a.managedSince.getTime() > newSince &&
        a.managedAssignedById !== galleristId,
    })),
    exhibitions: exhibitions.map((e) => {
      const last = e.stageEvents[0]
      const display = displayStage(e)
      return {
        id: e.id,
        title: e.mainTitle,
        artistName: fullName(e.user),
        display,
        line: adminStageLine(
          {
            stage: e.stage as Stage,
            display,
            stageChangedAt: e.stageChangedAt?.toISOString() ?? null,
            publishedAt: e.publishedAt?.toISOString() ?? null,
            updatedAt: e.updatedAt.toISOString(),
            lastEvent: last
              ? {
                  kind: last.kind as StageEventKind,
                  byName: last.byName,
                  byRole: last.byRole,
                  at: last.createdAt.toISOString(),
                  note: last.note,
                }
              : null,
          },
          now,
        ),
      }
    }),
    activity: events.map((e) => ({
      at: e.createdAt.toISOString(),
      action: actionLabel(e.action),
      record: recordText(e),
    })),
  }
}

/** The pickers' choices: gallerists who can take artists, and the artists The Art Room manages. */
export async function loadAssignChoices() {
  const [gallerists, artists] = await Promise.all([
    prisma.user.findMany({
      where: { galleristStatus: { in: ['active', 'invited'] } },
      orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
      select: {
        id: true,
        name: true,
        lastName: true,
        galleristStatus: true,
        galleristCutEnabled: true,
        _count: { select: { managedArtists: true } },
      },
    }),
    prisma.user.findMany({
      where: {
        userType: 'artist',
        managedById: null,
        OR: [{ galleristStatus: null }, { galleristStatus: 'deactivated' }],
      },
      orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
      select: {
        id: true,
        name: true,
        lastName: true,
        managedSince: true,
        _count: { select: { artworks: true, exhibitions: true } },
      },
    }),
  ])
  return {
    gallerists: gallerists.map((g) => ({
      id: g.id,
      name: fullName(g),
      invited: g.galleristStatus === 'invited',
      artists: g._count.managedArtists,
      cutEnabled: g.galleristCutEnabled,
    })),
    artists: artists.map((a) => ({
      id: a.id,
      name: fullName(a),
      artworks: a._count.artworks,
      exhibitions: a._count.exhibitions,
    })),
  }
}

export type AssignChoices = Awaited<ReturnType<typeof loadAssignChoices>>
