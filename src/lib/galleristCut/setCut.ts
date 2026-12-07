import { recordAudit } from '@/lib/gallerists/audit'
import type { Actor } from '@/lib/gallerists/actor'
import prisma from '@/lib/prisma'

import { INVALID_CUT, parseCutPct } from './cutMath'
import { cutChangeText } from './cutHistory'

/**
 * Change an artist's cut (docs/gallerist-cut GC2, decisions 2, 10): the admin, on the panel or the
 * gallerist's page, after the confirm dialog. Applies to prints paid from now on: a sold line keeps
 * the cut it stored when the buyer paid. One history row and one audit line per change. The caller
 * checks `gallerist.cuts`. Server only.
 *
 * `was` is the cut the admin saw: if it changed meanwhile (another tab, another admin), nothing is
 * written and they reload, so a confirm dialog's "instead of 20%" is always true.
 */

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

export type SetCutResult =
  | { ok: true; pct: number; changed: boolean }
  | { ok: false; status: number; error: string }

export async function setArtistCut({
  actor,
  artistId,
  pct: input,
  was,
}: {
  actor: Actor
  artistId: string
  pct: unknown
  was: number | null | undefined
}): Promise<SetCutResult> {
  const pct = parseCutPct(input)
  if (pct === null) return { ok: false, status: 400, error: INVALID_CUT }

  const artist = await prisma.user.findUnique({
    where: { id: artistId },
    select: {
      id: true,
      name: true,
      lastName: true,
      galleristCutPct: true,
      managedBy: {
        select: {
          id: true,
          name: true,
          lastName: true,
          galleristStatus: true,
          galleristCutEnabled: true,
        },
      },
    },
  })
  if (!artist) return { ok: false, status: 404, error: 'Artist not found.' }
  const gallerist = artist.managedBy
  if (
    !gallerist ||
    gallerist.id === artist.id ||
    (gallerist.galleristStatus !== 'active' && gallerist.galleristStatus !== 'invited')
  ) {
    return {
      ok: false,
      status: 409,
      error: `${fullName(artist)} has no gallerist, so there is no cut to set.`,
    }
  }
  if (!gallerist.galleristCutEnabled) {
    return {
      ok: false,
      status: 409,
      error: `${fullName(gallerist)}’s cut is off. Turn it on first.`,
    }
  }
  if (was !== undefined && was !== artist.galleristCutPct) {
    return {
      ok: false,
      status: 409,
      error: `${fullName(artist)}’s cut changed meanwhile. Reload the page and try again.`,
    }
  }
  if (artist.galleristCutPct === pct) return { ok: true, pct, changed: false }

  const now = new Date()
  const by = actor.person
  const written = await prisma.$transaction(async (tx) => {
    // Only if nothing moved since we read it: the gallerist and the cut.
    const updated = await tx.user.updateMany({
      where: { id: artist.id, managedById: gallerist.id, galleristCutPct: artist.galleristCutPct },
      data: {
        galleristCutPct: pct,
        galleristCutChangedAt: now,
        galleristCutChangedById: by.id,
      },
    })
    if (updated.count !== 1) return false
    await tx.galleristCutChange.create({
      data: {
        artistId: artist.id,
        at: now,
        galleristId: gallerist.id,
        galleristName: fullName(gallerist),
        oldPct: artist.galleristCutPct,
        newPct: pct,
        byId: by.id,
        byName: by.name,
      },
    })
    return true
  })
  if (!written) {
    return {
      ok: false,
      status: 409,
      error: `${fullName(artist)}’s cut changed meanwhile. Reload the page and try again.`,
    }
  }

  await recordAudit(actor, {
    action: 'artist.cut',
    record: { type: 'artist', id: artist.id, label: fullName(artist) },
    details: {
      cut: cutChangeText(artist.galleristCutPct, pct),
      cutGallerist: fullName(gallerist),
    },
  })
  return { ok: true, pct, changed: true }
}
