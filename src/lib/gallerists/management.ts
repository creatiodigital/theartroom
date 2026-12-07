import { randomBytes } from 'node:crypto'

import { sendArtistsChangedEmail, sendGalleristInviteEmail } from '@/lib/emails/galleristEmails'
import { cutChangeText, cutResetData, cutResetRows } from '@/lib/galleristCut/cutHistory'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { selfActor, type Actor } from './actor'
import { recordAudit } from './audit'
import { roleOf } from './permissions'

/**
 * Gallerist management (docs/gallerists G6, admin-gallerists, admin-gallerist-detail,
 * admin-gallerist-dialogs): who manages which artist, inviting, deactivating, reactivating. THE one
 * place for these moves: every route and dialog goes through here. Admin only (the routes check
 * `gallerist.manage` / `artist.reassign`). Server only.
 *
 * Taking artists from a gallerist ends her access to them at once: her view as them is re-checked
 * on every request (G1) and her editing locks on their records are released here (G3); what she
 * hasn't saved stays on her device. Exhibitions keep their stage; nothing is deleted.
 */

export const THE_ART_ROOM = 'The Art Room'
/** How long the invite's set-password link works. */
export const INVITE_DAYS = 7

type Failure = { ok: false; status: number; error: string }
const fail = (status: number, error: string): Failure => ({ ok: false, status, error })

const fullName = (u: { name: string; lastName: string }) => `${u.name} ${u.lastName}`.trim()

/** The emails a move sends go out after it's done; a failed one is reported, never fatal. */
async function notify(to: string | null, run: (to: string) => Promise<{ ok: boolean }>) {
  if (!to) return
  const sent = await run(to).catch(() => ({ ok: false }))
  if (!sent.ok) {
    captureError(new Error('gallerist email not sent'), {
      flow: 'email',
      stage: 'gallerist-management',
      level: 'warning',
    })
  }
}

/** Every record of an artist a lock can be on: the profile, their exhibitions and artworks. */
async function recordsOf(artistIds: string[]) {
  const [exhibitions, artworks] = await Promise.all([
    prisma.exhibition.findMany({ where: { userId: { in: artistIds } }, select: { id: true } }),
    prisma.artwork.findMany({ where: { userId: { in: artistIds } }, select: { id: true } }),
  ])
  return [
    { recordType: 'artist', ids: artistIds },
    { recordType: 'exhibition', ids: exhibitions.map((e) => e.id) },
    { recordType: 'artwork', ids: artworks.map((a) => a.id) },
  ].filter((r) => r.ids.length > 0)
}

/** Releases what `holderId` holds on those artists' records (G3 locks). */
async function releaseLocksOn(holderId: string, artistIds: string[]) {
  const records = await recordsOf(artistIds)
  if (records.length === 0) return
  await prisma.editLock.deleteMany({
    where: {
      holderId,
      OR: records.map((r) => ({ recordType: r.recordType, recordId: { in: r.ids } })),
    },
  })
}

/**
 * Who manages these artists: a gallerist (active or invited) or `null` = The Art Room. One artist
 * or many (Assign artists…, Move to, Remove from Maria, Managed by, Add user's Managed by). Artists
 * already there are left alone. Each change is logged ("Reassigned", from → to); the gallerist who
 * loses artists gets an email, and so does the one who gets them, whether they come from The Art
 * Room or from another gallerist (Q-G19: "Eduardo assigned you 2 artists: …"). Artists aren't
 * notified. Deactivating a gallerist doesn't come through here and sends nothing.
 */
export async function setManagedBy({
  actor,
  artistIds,
  galleristId,
}: {
  actor: Actor
  artistIds: string[]
  galleristId: string | null
}): Promise<{ ok: true; changed: number } | Failure> {
  const ids = [...new Set(artistIds)].filter((id) => typeof id === 'string' && id)
  if (ids.length === 0) return fail(400, 'Choose at least one artist.')

  const artists = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      lastName: true,
      userType: true,
      galleristStatus: true,
      managedById: true,
      galleristCutPct: true,
      managedBy: { select: { id: true, name: true, lastName: true, email: true } },
    },
  })
  // Artists only; a gallerist (active or invited) is never managed by another.
  const isArtist = (a: (typeof artists)[number]) =>
    a.userType === 'artist' && a.galleristStatus !== 'active' && a.galleristStatus !== 'invited'
  if (artists.length !== ids.length || !artists.every(isArtist)) {
    return fail(400, 'Only artists can be managed by a gallerist.')
  }

  const target = galleristId
    ? await prisma.user.findFirst({
        where: { id: galleristId, galleristStatus: { in: ['active', 'invited'] } },
        select: { id: true, name: true, lastName: true, email: true },
      })
    : null
  if (galleristId && !target) return fail(400, 'That gallerist can’t take artists.')
  if (target && ids.includes(target.id))
    return fail(400, 'A gallerist can’t manage their own account.')

  const changed = artists.filter((a) => a.managedById !== (target?.id ?? null))
  if (changed.length === 0) return { ok: true, changed: 0 }

  // Their cut starts at "no cut set" with the new gallerist, or with none (docs/gallerist-cut
  // decision 11); sales already paid keep the cut they stored.
  const now = new Date()
  await prisma.$transaction([
    prisma.user.updateMany({
      where: { id: { in: changed.map((a) => a.id) } },
      data: {
        managedById: target?.id ?? null,
        managedSince: now,
        managedAssignedById: actor.id,
        ...cutResetData(now, actor.person),
      },
    }),
    prisma.galleristCutChange.createMany({
      data: cutResetRows(changed, target, actor.person, now),
    }),
  ])

  // Per previous gallerist: her locks on them go, then one email for all she lost.
  const losers = new Map<
    string,
    { person: NonNullable<(typeof changed)[number]['managedBy']>; names: string[] }
  >()
  for (const artist of changed) {
    if (!artist.managedBy) continue
    const entry = losers.get(artist.managedBy.id) ?? { person: artist.managedBy, names: [] }
    entry.names.push(fullName(artist))
    losers.set(artist.managedBy.id, entry)
  }
  for (const [loserId, { person, names }] of losers) {
    await releaseLocksOn(
      loserId,
      changed.filter((a) => a.managedById === loserId).map((a) => a.id),
    )
    await notify(person.email, (to) =>
      sendArtistsChangedEmail(to, { name: person.name, artistNames: names, change: 'removed' }),
    )
  }
  // The gallerist who gets them, from The Art Room or from another gallerist (Q-G19).
  if (target) {
    await notify(target.email, (to) =>
      sendArtistsChangedEmail(to, {
        name: target.name,
        artistNames: changed.map(fullName),
        change: 'added',
        by: actor.name,
      }),
    )
  }

  for (const artist of changed) {
    await recordAudit(actor, {
      action: 'artist.reassign',
      record: { type: 'artist', id: artist.id, label: fullName(artist) },
      details: {
        from: artist.managedBy ? fullName(artist.managedBy) : THE_ART_ROOM,
        to: target ? fullName(target) : THE_ART_ROOM,
        ...(artist.galleristCutPct !== null && {
          cut: cutChangeText(artist.galleristCutPct, null),
        }),
      },
    })
  }
  return { ok: true, changed: changed.length }
}

/**
 * Deactivate gallerist (admin-gallerist-dialogs §5): her access ends now (the role is read from
 * the database on every request, and `sessionsRevokedAt` ends every session she has open), her
 * locks are released, her artists come back to The Art Room. Exhibitions stay as they are; nothing
 * is deleted. Her own artist account stays an artist: she can sign in again as one.
 */
export async function deactivateGallerist({
  actor,
  galleristId,
}: {
  actor: Actor
  galleristId: string
}): Promise<{ ok: true; artists: string[] } | Failure> {
  const gallerist = await prisma.user.findFirst({
    where: { id: galleristId, galleristStatus: 'active' },
    select: {
      id: true,
      name: true,
      lastName: true,
      managedArtists: { select: { id: true, name: true, lastName: true, galleristCutPct: true } },
    },
  })
  if (!gallerist) return fail(409, 'Only an active gallerist can be deactivated.')
  if (gallerist.id === actor.id) return fail(400, 'You can’t deactivate yourself.')

  const now = new Date()
  const artistIds = gallerist.managedArtists.map((a) => a.id)
  await prisma.$transaction([
    prisma.user.update({
      where: { id: gallerist.id },
      data: { galleristStatus: 'deactivated', galleristStatusAt: now, sessionsRevokedAt: now },
    }),
    prisma.user.updateMany({
      where: { managedById: gallerist.id },
      data: {
        managedById: null,
        managedSince: now,
        managedAssignedById: actor.id,
        ...cutResetData(now, actor.person),
      },
    }),
    // Back with The Art Room: no cut (docs/gallerist-cut). Cuts on sales already paid stay theirs.
    prisma.galleristCutChange.createMany({
      data: cutResetRows(gallerist.managedArtists, null, actor.person, now),
    }),
    // Every lock she holds, on any record.
    prisma.editLock.deleteMany({ where: { holderId: gallerist.id } }),
  ])

  await recordAudit(actor, {
    action: 'gallerist.deactivate',
    record: { type: 'gallerist', id: gallerist.id, label: fullName(gallerist) },
    details: { artists: artistIds.length },
  })
  for (const artist of gallerist.managedArtists) {
    await recordAudit(actor, {
      action: 'artist.reassign',
      record: { type: 'artist', id: artist.id, label: fullName(artist) },
      details: {
        from: fullName(gallerist),
        to: THE_ART_ROOM,
        ...(artist.galleristCutPct !== null && {
          cut: cutChangeText(artist.galleristCutPct, null),
        }),
      },
    })
  }
  return { ok: true, artists: gallerist.managedArtists.map(fullName) }
}

/** Reactivate (admin-gallerists ⋮): access back, with no artists (the admin reassigns them). */
export async function reactivateGallerist({
  actor,
  galleristId,
}: {
  actor: Actor
  galleristId: string
}): Promise<{ ok: true } | Failure> {
  const gallerist = await prisma.user.findFirst({
    where: { id: galleristId, galleristStatus: 'deactivated' },
    select: { id: true, name: true, lastName: true },
  })
  if (!gallerist) return fail(409, 'Only a deactivated gallerist can be reactivated.')
  await prisma.user.update({
    where: { id: gallerist.id },
    data: { galleristStatus: 'active', galleristStatusAt: new Date() },
  })
  await recordAudit(actor, {
    action: 'gallerist.reactivate',
    record: { type: 'gallerist', id: gallerist.id, label: fullName(gallerist) },
  })
  return { ok: true }
}

/**
 * Make an account that's already in the gallery a gallerist, now (owner, 2026-12-04: "I don't need
 * to send an invite if the artist is already in the gallery"): the same login, the gallerist role
 * from their next request (the session re-reads it). No invite, no email, nothing to accept. An
 * artist a gallerist manages comes back to The Art Room first (a gallerist is never managed by
 * another). Optional: artists assigned right away (that sends Q-G19's "assigned you" email).
 */
export async function makeGallerist({
  actor,
  userId,
  artistIds,
}: {
  actor: Actor
  userId: string
  artistIds: string[]
}): Promise<{ ok: true; id: string } | Failure> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      lastName: true,
      userType: true,
      galleristStatus: true,
      galleristSince: true,
      managedById: true,
    },
  })
  if (!user) return fail(404, 'Account not found.')
  if (roleOf(user) === 'admin') return fail(400, 'An admin can’t be a gallerist.')
  if (user.galleristStatus === 'active') return fail(409, 'This person is already a gallerist.')
  if (user.galleristStatus === 'invited') {
    return fail(
      409,
      'They already have an invite. Cancel it from Gallerists › Invited, then make them a gallerist.',
    )
  }
  if (user.galleristStatus === 'deactivated') {
    return fail(409, 'This gallerist is deactivated: reactivate them from the Gallerists list.')
  }

  if (user.managedById) {
    const back = await setManagedBy({ actor, artistIds: [user.id], galleristId: null })
    if (!back.ok) return back
  }
  const now = new Date()
  await prisma.user.update({
    where: { id: user.id },
    data: {
      galleristStatus: 'active',
      galleristStatusAt: now,
      galleristSince: user.galleristSince ?? now,
    },
  })
  await recordAudit(actor, {
    action: 'gallerist.make',
    record: { type: 'gallerist', id: user.id, label: fullName(user) },
  })

  const others = artistIds.filter((id) => id !== user.id)
  if (others.length > 0) {
    const assigned = await setManagedBy({ actor, artistIds: others, galleristId: user.id })
    if (!assigned.ok) return assigned
  }
  return { ok: true, id: user.id }
}

/** A fresh set-password link on the account, and the invite email with it. */
async function sendInvite(
  user: { id: string; name: string; email: string | null },
  origin: string,
) {
  const token = randomBytes(32).toString('hex')
  await prisma.user.update({
    where: { id: user.id },
    data: {
      magicLinkToken: token,
      magicLinkExpiry: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    },
  })
  await notify(user.email, (to) =>
    sendGalleristInviteEmail(to, {
      name: user.name,
      setPasswordUrl: `${origin}/reset-password?token=${token}`,
      days: INVITE_DAYS,
    }),
  )
}

/** A handler for a new account: the name, made unique. */
async function freeHandler(name: string, lastName: string): Promise<string> {
  const base =
    `${name}-${lastName}`
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/--+/g, '-') || 'gallerist'
  for (let n = 0; n < 50; n++) {
    const handler = n === 0 ? base : `${base}-${n + 1}`
    if (!(await prisma.user.findUnique({ where: { handler }, select: { id: true } })))
      return handler
  }
  return `${base}-${randomBytes(3).toString('hex')}`
}

export const normalizeEmail = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : ''

/**
 * Invite gallerist (admin-gallerist-dialogs §4). A new account, or her existing artist account
 * found by the same email (`linkAccountId`, decision 6). She's `invited` until she sets her password
 * through the emailed link (then `active`, `activateInvitedGallerist`); until then her role is an
 * artist's. Optional: artists assigned to her right away.
 */
export async function inviteGallerist({
  actor,
  name,
  lastName,
  email,
  linkAccountId,
  artistIds,
  origin,
}: {
  actor: Actor
  name: string
  lastName: string
  email: string
  linkAccountId: string | null
  artistIds: string[]
  origin: string
}): Promise<{ ok: true; id: string } | Failure> {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      lastName: true,
      userType: true,
      galleristStatus: true,
      managedById: true,
    },
  })

  let user: { id: string; name: string; lastName: string; email: string | null }
  const now = new Date()
  if (existing) {
    if (existing.id !== linkAccountId) {
      return fail(409, 'An account with this email already exists: link it instead.')
    }
    if (roleOf(existing) === 'admin') return fail(400, 'An admin can’t be a gallerist.')
    if (existing.galleristStatus === 'active' || existing.galleristStatus === 'invited') {
      return fail(409, 'This person is already a gallerist.')
    }
    if (existing.galleristStatus === 'deactivated') {
      return fail(409, 'This gallerist is deactivated: reactivate them from the Gallerists list.')
    }
    // A gallerist is never managed by another: an artist someone manages comes back to you first.
    if (existing.managedById) {
      const back = await setManagedBy({ actor, artistIds: [existing.id], galleristId: null })
      if (!back.ok) return back
    }
    user = await prisma.user.update({
      where: { id: existing.id },
      data: { galleristStatus: 'invited', galleristStatusAt: now },
      select: { id: true, name: true, lastName: true, email: true },
    })
  } else {
    if (!name || !lastName) return fail(400, 'Enter the first and last name.')
    user = await prisma.user.create({
      data: {
        name,
        lastName,
        email,
        handler: await freeHandler(name, lastName),
        biography: '',
        userType: 'artist',
        // No password until she sets one through the invite.
        galleristStatus: 'invited',
        galleristStatusAt: now,
      },
      select: { id: true, name: true, lastName: true, email: true },
    })
  }

  await sendInvite(user, origin)
  await recordAudit(actor, {
    action: 'gallerist.invite',
    record: { type: 'gallerist', id: user.id, label: fullName(user) },
    details: existing ? { linked: true } : {},
  })

  if (artistIds.length > 0) {
    const assigned = await setManagedBy({ actor, artistIds, galleristId: user.id })
    if (!assigned.ok) return assigned
  }
  return { ok: true, id: user.id }
}

/** Resend invite: a new link (the old one stops working) and the email again. */
export async function resendGalleristInvite({
  actor,
  galleristId,
  origin,
}: {
  actor: Actor
  galleristId: string
  origin: string
}): Promise<{ ok: true } | Failure> {
  const user = await prisma.user.findFirst({
    where: { id: galleristId, galleristStatus: 'invited' },
    select: { id: true, name: true, lastName: true, email: true },
  })
  if (!user) return fail(409, 'Only an invited gallerist gets the invite again.')
  await prisma.user.update({ where: { id: user.id }, data: { galleristStatusAt: new Date() } })
  await sendInvite(user, origin)
  await recordAudit(actor, {
    action: 'gallerist.invite',
    record: { type: 'gallerist', id: user.id, label: fullName(user) },
    details: { resent: true },
  })
  return { ok: true }
}

/**
 * Cancel invite: not a gallerist any more, the link stops working, any artist assigned to her
 * comes back to The Art Room. The account itself stays (an artist account; nothing is deleted).
 */
export async function cancelGalleristInvite({
  actor,
  galleristId,
}: {
  actor: Actor
  galleristId: string
}): Promise<{ ok: true } | Failure> {
  const user = await prisma.user.findFirst({
    where: { id: galleristId, galleristStatus: 'invited' },
    select: { id: true, name: true, lastName: true, managedArtists: { select: { id: true } } },
  })
  if (!user) return fail(409, 'Only an invite that wasn’t accepted can be canceled.')
  if (user.managedArtists.length > 0) {
    await setManagedBy({
      actor,
      artistIds: user.managedArtists.map((a) => a.id),
      galleristId: null,
    })
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      galleristStatus: null,
      galleristStatusAt: new Date(),
      // Back to how everyone starts (docs/gallerist-cut, the cut switch).
      galleristCutEnabled: false,
      magicLinkToken: null,
      magicLinkExpiry: null,
    },
  })
  await recordAudit(actor, {
    action: 'gallerist.invite-cancel',
    record: { type: 'gallerist', id: user.id, label: fullName(user) },
  })
  return { ok: true }
}

/**
 * She set her password through the invite: an invited gallerist becomes active (called by the
 * reset-password route, which verified the link). Logged as her own step.
 */
export async function activateInvitedGallerist(userId: string): Promise<void> {
  const user = await prisma.user.findFirst({
    where: { id: userId, galleristStatus: 'invited' },
    select: { id: true, name: true, lastName: true, userType: true, galleristSince: true },
  })
  if (!user) return
  const now = new Date()
  await prisma.user.update({
    where: { id: user.id },
    data: {
      galleristStatus: 'active',
      galleristStatusAt: now,
      galleristSince: user.galleristSince ?? now,
    },
  })
  await recordAudit(
    selfActor({ id: user.id, userType: user.userType, role: 'gallerist', name: user.name }),
    {
      action: 'gallerist.activate',
      record: { type: 'gallerist', id: user.id, label: fullName(user) },
    },
  )
}
