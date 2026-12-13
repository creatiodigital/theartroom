import { loadGallerists, type GalleristRow } from '@/lib/gallerists/team'
import prisma from '@/lib/prisma'
import { getGalleryCommission, getOriginalsPricing } from '@/lib/settings'

import type { CutKind } from './cutMath'
import { loadDoneCutLines, type DoneCutLine } from './doneLines'
import { loadCutLedger } from './ledger'
import { unpaidBalance } from './monthStates'
import {
  addLine,
  emptyTotals,
  madridYearMonth,
  sumTotals,
  type CurrencyTotal,
  type CutTotals,
} from './panelView'

/**
 * Admin › Team › Gallerists, the cuts panel (docs/gallerist-cut GC2, admin-cuts.dc.html): every
 * gallerist with the artists they manage, each artist's cut now, and the year's money from the
 * lines' STORED cuts, counted when the order was Done (rule 3; decision 9). Admin only: the page
 * checks `gallerist.cut`. Server only.
 */

export type CutHistoryEntry = {
  /** null = no cut set. */
  pct: number | null
  /** The gallerist then; null = no gallerist (managed by The Art Room). */
  gallerist: string | null
  /** ISO. */
  from: string | null
  /** ISO; null = still. */
  to: string | null
  by: string | null
}

export type CutArtist = {
  id: string
  name: string
  firstName: string
  /** Managed by this gallerist now; false: a past artist whose cuts count in the year. */
  current: boolean
  /** A past artist: who manages them now ("you" = The Art Room). */
  nowWith: string | null
  /** The cut now; null = no cut set (decision 11); 0 while the gallerist's cut is off. */
  pct: number | null
  /** ISO: when the cut now was set. */
  since: string | null
  /** The cut before, with the same gallerist: "was 15%". */
  wasPct: number | null
  /** ISO: when this gallerist got the artist. */
  assignedAt: string | null
  totals: CutTotals
  /** Newest first. */
  history: CutHistoryEntry[]
  /**
   * Their cut on originals, set apart (docs/unique-sales UQ2): null = no cut set; 0 while the
   * gallerist's cut is off. The money above counts prints only, until originals are sold.
   */
  originals: { pct: number | null; history: CutHistoryEntry[] }
}

export type CutGroup = {
  gallerist: GalleristRow & { firstName: string }
  /** No longer a gallerist at all (an invite canceled after cuts were stored): past cuts only. */
  former: boolean
  artists: CutArtist[]
  /** Their artists with no cut set. */
  withoutCut: number
  totals: CutTotals
  /**
   * What no statement has paid yet, per currency (Q-GC4). Below zero (a refund after they were
   * paid): Deactivate says so, and Payouts › Gallerists settles it by hand.
   */
  unpaid: CurrencyTotal[]
}

export type CutPanelData = {
  year: number
  /** Years with counted cuts, and this year, newest first. */
  years: number[]
  /**
   * The commissions now, in percent (Sales › Pricing). On prints, on top of the artist's price; on
   * originals, taken out of the piece's price, null until the super admin sets it.
   */
  rates: { openPct: number; limitedPct: number; originalsPct: number | null }
  groups: CutGroup[]
  totals: CutTotals
  /** "Nils Berg (Maria López)": artists with a gallerist and no cut set. */
  withoutCut: { artist: string; gallerist: string }[]
  /** Artists The Art Room manages: no gallerist, no cut. */
  adminManaged: number
  onlineCount: number
}

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

type ChangeRow = {
  artistId: string
  kind: string
  at: Date
  galleristId: string | null
  galleristName: string | null
  oldPct: number | null
  newPct: number | null
  byName: string
}

/** Periods from the change rows (oldest first in), newest first out; one period with none. */
function historyOf(
  rows: ChangeRow[],
  fallback: { pct: number | null; gallerist: string | null; from: string | null },
): CutHistoryEntry[] {
  if (rows.length === 0) return [{ ...fallback, to: null, by: null }]
  return rows
    .map((row, i) => ({
      pct: row.newPct,
      gallerist: row.galleristId ? row.galleristName : null,
      from: row.at.toISOString(),
      to: rows[i + 1]?.at.toISOString() ?? null,
      by: row.byName,
    }))
    .reverse()
}

/** A past artist with no change rows: nothing known. */
const NO_HISTORY = { pct: null, gallerist: null, from: null }

export function currentMadridYear(now = new Date()) {
  return madridYearMonth(now).year
}

export async function loadCutPanel(viewerId: string, year: number): Promise<CutPanelData> {
  const [{ rows, onlineCount }, gallerists, lines, commission, originals, adminManaged, ledger] =
    await Promise.all([
      loadGallerists(viewerId),
      prisma.user.findMany({
        where: { galleristStatus: { not: null } },
        select: {
          id: true,
          name: true,
          managedArtists: {
            orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
            select: {
              id: true,
              name: true,
              lastName: true,
              galleristCutPct: true,
              galleristCutChangedAt: true,
              galleristOriginalsCutPct: true,
              managedSince: true,
            },
          },
        },
      }),
      loadDoneCutLines(),
      getGalleryCommission(),
      getOriginalsPricing(),
      prisma.user.count({
        where: {
          userType: 'artist',
          managedById: null,
          OR: [{ galleristStatus: null }, { galleristStatus: 'deactivated' }],
        },
      }),
      loadCutLedger(),
    ])

  const thisYear = currentMadridYear()
  const years = [...new Set([thisYear, ...lines.map((l) => madridYearMonth(l.doneAt).year)])].sort(
    (a, b) => b - a,
  )
  const inYear = lines.filter((l) => madridYearMonth(l.doneAt).year === year)

  // A gallerist's own artworks never store a cut (rule 2), so a line's artist is never them.
  const byPair = new Map<string, DoneCutLine[]>()
  for (const line of inYear) {
    const key = `${line.galleristId}:${line.artistId}`
    byPair.set(key, [...(byPair.get(key) ?? []), line])
  }
  const totalsOf = (list: DoneCutLine[] = []) => list.reduce(addLine, emptyTotals())

  const managed = new Map(gallerists.map((g) => [g.id, g]))
  const currentIds = new Set(gallerists.flatMap((g) => g.managedArtists.map((a) => a.id)))
  const pastIds = [
    ...new Set(
      inYear
        .filter((l) => !managed.get(l.galleristId)?.managedArtists.some((a) => a.id === l.artistId))
        .map((l) => l.artistId),
    ),
  ]

  const [changes, pastArtists] = await Promise.all([
    prisma.galleristCutChange.findMany({
      where: { artistId: { in: [...currentIds, ...pastIds] } },
      orderBy: { at: 'asc' },
      select: {
        artistId: true,
        kind: true,
        at: true,
        galleristId: true,
        galleristName: true,
        oldPct: true,
        newPct: true,
        byName: true,
      },
    }),
    prisma.user.findMany({
      where: { id: { in: pastIds } },
      select: {
        id: true,
        name: true,
        lastName: true,
        managedBy: { select: { name: true, lastName: true } },
      },
    }),
  ])
  const changesOf = (artistId: string, kind: CutKind) =>
    changes.filter((c) => c.artistId === artistId && c.kind === kind)
  const pastById = new Map(pastArtists.map((a) => [a.id, a]))

  // Cuts stay with whoever earned them (decision 9), also someone who is no gallerist any more.
  const listed = new Set(rows.map((r) => r.id))
  const formerIds = [...new Set(inYear.map((l) => l.galleristId))].filter((id) => !listed.has(id))
  const formers = formerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: formerIds } },
        select: { id: true, name: true, lastName: true, email: true, galleristStatusAt: true },
      })
    : []
  const formerRows: GalleristRow[] = formers.map((f) => ({
    id: f.id,
    name: fullName(f),
    email: f.email,
    status: 'deactivated',
    statusAt: f.galleristStatusAt?.toISOString() ?? null,
    artists: 0,
    artistNames: [],
    inProgress: { total: 0, ready: 0 },
    lastSeenAt: null,
    online: false,
    editing: null,
    cutEnabled: false,
  }))
  const formerSet = new Set(formerIds)

  const groups: CutGroup[] = [...rows, ...formerRows].map((row) => {
    const own = managed.get(row.id)
    const galleristName = row.name
    // Their cut is off (./cutSwitch): 0%, whatever each artist's stored % is. It's back once on.
    const off = !row.cutEnabled
    const current: CutArtist[] = (own?.managedArtists ?? []).map((a) => {
      const history = changesOf(a.id, 'prints')
      const since = a.managedSince?.toISOString() ?? null
      const last = history[history.length - 1]
      // "was 15%": the cut before this one, while with the same gallerist.
      const wasPct =
        !off &&
        a.galleristCutPct !== null &&
        last &&
        last.newPct === a.galleristCutPct &&
        last.galleristId === row.id &&
        last.oldPct !== null
          ? last.oldPct
          : null
      return {
        id: a.id,
        name: fullName(a),
        firstName: a.name,
        current: true,
        nowWith: null,
        pct: off ? 0 : a.galleristCutPct,
        since:
          off || a.galleristCutPct === null
            ? null
            : (a.galleristCutChangedAt?.toISOString() ?? null),
        wasPct,
        assignedAt: since,
        totals: totalsOf(byPair.get(`${row.id}:${a.id}`)),
        history: historyOf(history, {
          pct: a.galleristCutPct,
          gallerist: galleristName,
          from: since,
        }),
        originals: {
          pct: off ? 0 : a.galleristOriginalsCutPct,
          history: historyOf(changesOf(a.id, 'originals'), {
            pct: a.galleristOriginalsCutPct,
            gallerist: galleristName,
            from: since,
          }),
        },
      }
    })
    const currentHere = new Set(current.map((a) => a.id))
    const past: CutArtist[] = [
      ...new Set(
        inYear
          .filter((l) => l.galleristId === row.id && !currentHere.has(l.artistId))
          .map((l) => l.artistId),
      ),
    ]
      .map((artistId): CutArtist => {
        const person = pastById.get(artistId)
        const name = person
          ? fullName(person)
          : (inYear.find((l) => l.artistId === artistId)?.artistName ?? '')
        return {
          id: artistId,
          name,
          firstName: person?.name ?? name.split(' ')[0],
          current: false,
          nowWith: person?.managedBy ? fullName(person.managedBy) : 'you',
          pct: null,
          since: null,
          wasPct: null,
          assignedAt: null,
          totals: totalsOf(byPair.get(`${row.id}:${artistId}`)),
          history: historyOf(changesOf(artistId, 'prints'), NO_HISTORY),
          originals: {
            pct: null,
            history: historyOf(changesOf(artistId, 'originals'), NO_HISTORY),
          },
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
    const artists = [...current, ...past]
    return {
      gallerist: {
        ...row,
        firstName: own?.name ?? formers.find((f) => f.id === row.id)?.name ?? row.name,
      },
      former: formerSet.has(row.id),
      artists,
      withoutCut: current.filter((a) => a.pct === null).length,
      totals: sumTotals(artists.map((a) => a.totals)),
      unpaid: unpaidBalance(ledger.filter((e) => e.galleristId === row.id)),
    }
  })

  return {
    year,
    years,
    rates: {
      openPct: commission.pct,
      limitedPct: commission.limitedPct,
      originalsPct: originals.commissionPct,
    },
    groups,
    totals: sumTotals(groups.map((g) => g.totals)),
    withoutCut: groups
      .filter((g) => g.gallerist.status !== 'deactivated')
      .flatMap((g) =>
        g.artists
          .filter((a) => a.current && a.pct === null)
          .map((a) => ({ artist: a.name, gallerist: g.gallerist.name })),
      ),
    adminManaged,
    onlineCount,
  }
}
