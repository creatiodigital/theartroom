import { NextResponse } from 'next/server'

import { Prisma } from '@/generated/prisma/client'
import type { EditLock } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'

import { actedAs, getActor, lockedExhibitionError, seesOwnerView, type Actor } from './actor'
import { recordAudit } from './audit'
import {
  LOCK_EXPIRY_MINUTES,
  STALE_MESSAGE,
  editingMessage,
  type LockHolder,
  type LockRecordType,
  type LockReply,
} from './locks'
import { can, galleristArtistsWhere } from './permissions'
import { isLockedStage } from './stages'

/**
 * Editing locks, server side (docs/gallerists G3): who may hold one, taking, keeping, releasing and
 * taking over a lock, the refusal a save gets while someone else holds it, and the version check.
 * The timings and shapes are ./locks. A lock lives in EditLock, one row per record; a row whose
 * heartbeat is older than LOCK_EXPIRY_MINUTES is free.
 */

const expiryCutoff = () => new Date(Date.now() - LOCK_EXPIRY_MINUTES * 60_000)
const isLive = (lock: Pick<EditLock, 'heartbeatAt'>) => lock.heartbeatAt >= expiryCutoff()

/** A record someone may lock: its name (for the log and Active now) and, for an exhibition, its stage. */
export type LockTarget = {
  type: LockRecordType
  id: string
  label: string
  /** The exhibition's review stage (G2); null for artists and artworks. */
  stage: string | null
}

/**
 * The record, when `actor` may edit it: the owner's view (the owner, whoever views as them, an
 * admin). Null otherwise, and for a record that doesn't exist: the API answers 404 for both.
 */
export async function lockTarget(
  actor: Actor,
  type: LockRecordType,
  id: string,
): Promise<LockTarget | null> {
  if (type === 'exhibition') {
    const row = await prisma.exhibition.findUnique({
      where: { id },
      select: { userId: true, mainTitle: true, stage: true },
    })
    if (!row || !seesOwnerView(actor, row.userId)) return null
    return { type, id, label: row.mainTitle, stage: row.stage }
  }
  if (type === 'artwork') {
    const row = await prisma.artwork.findUnique({
      where: { id },
      select: { userId: true, title: true, name: true },
    })
    if (!row || !seesOwnerView(actor, row.userId)) return null
    return { type, id, label: row.title || row.name, stage: null }
  }
  const row = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, lastName: true },
  })
  if (!row || !seesOwnerView(actor, row.id)) return null
  return { type, id, label: `${row.name} ${row.lastName}`.trim(), stage: null }
}

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name

function holderOf(lock: EditLock): LockHolder {
  return {
    name: lock.holderName,
    firstName: firstNameOf(lock.holderName),
    role: lock.holderRole,
    asName: lock.asUserName,
    since: lock.acquiredAt.toISOString(),
    activeAt: lock.heartbeatAt.toISOString(),
  }
}

function heldReply(actor: Actor, lock: EditLock): LockReply {
  return {
    status: 'held',
    holder: holderOf(lock),
    // Only an admin takes over (decision: gallerists can't, not even from an artist).
    canTakeOver: can(actor.role, 'lock.take-over'),
    takenFromMe: lock.takenFromId === actor.person.id,
  }
}

/** The real person's full name, as it is now (the session only carries the first one). */
async function fullNameOf(actor: Actor): Promise<string> {
  const person = await prisma.user.findUnique({
    where: { id: actor.person.id },
    select: { name: true, lastName: true },
  })
  return person ? `${person.name} ${person.lastName}`.trim() : actor.person.name
}

/**
 * Whom a lock names: the real person (an admin viewing as a gallerist is the admin here, not her),
 * and whom they act as (her, or one of her artists via her). What they may do stays the actor's.
 */
const asFields = (actor: Actor) => {
  const as = actedAs(actor)
  return { holderRole: actor.person.role, asUserId: as?.id ?? null, asUserName: as?.name ?? null }
}

const holderFields = async (actor: Actor) => ({
  holderId: actor.person.id,
  holderName: await fullNameOf(actor),
  ...asFields(actor),
})

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'

/** A record in a locked review stage is read-only for everyone but an admin (G2). */
const stageLocksOut = (actor: Actor, target: LockTarget) =>
  actor.role !== 'admin' && target.stage !== null && isLockedStage(target.stage)

/**
 * Take the lock, or keep it (the heartbeat is this same call): yours when it's free, expired or
 * already yours. Otherwise who holds it. Never takes it from a live holder (that's `takeOver`).
 */
export async function acquireEditLock(actor: Actor, target: LockTarget): Promise<LockReply> {
  const key = { recordType: target.type, recordId: target.id }
  if (stageLocksOut(actor, target)) {
    await prisma.editLock.deleteMany({ where: { ...key, holderId: actor.person.id } })
    return { status: 'stage' }
  }
  await touchPresence(actor.person.id)
  const now = new Date()

  // Already mine: the heartbeat.
  const kept = await prisma.editLock.updateMany({
    where: { ...key, holderId: actor.person.id },
    data: { heartbeatAt: now, ...asFields(actor) },
  })
  if (kept.count > 0) return { status: 'mine' }

  const holder = await holderFields(actor)
  // Expired: it's free.
  const taken = await prisma.editLock.updateMany({
    where: { ...key, heartbeatAt: { lt: expiryCutoff() } },
    data: { ...holder, acquiredAt: now, heartbeatAt: now, takenFromId: null },
  })
  if (taken.count > 0) return { status: 'mine' }

  // Nobody had it. Two people opening it at once: the unique key lets one in.
  try {
    await prisma.editLock.create({ data: { ...key, ...holder, acquiredAt: now, heartbeatAt: now } })
    return { status: 'mine' }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
  }
  const current = await prisma.editLock.findUnique({
    where: { recordType_recordId: key },
  })
  if (!current) return { status: 'free' }
  return current.holderId === actor.person.id ? { status: 'mine' } : heldReply(actor, current)
}

/** Who holds it, without taking it: a read-only editor watching for "Maria has finished". */
export async function peekEditLock(actor: Actor, target: LockTarget): Promise<LockReply> {
  if (stageLocksOut(actor, target)) return { status: 'stage' }
  await touchPresence(actor.person.id)
  const current = await prisma.editLock.findUnique({
    where: { recordType_recordId: { recordType: target.type, recordId: target.id } },
  })
  if (!current || !isLive(current)) return { status: 'free' }
  return current.holderId === actor.person.id ? { status: 'mine' } : heldReply(actor, current)
}

/** Let go (the editor closed). Only your own lock; a no-op otherwise. */
export async function releaseEditLock(actor: Actor, type: LockRecordType, id: string) {
  await prisma.editLock.deleteMany({
    where: { recordType: type, recordId: id, holderId: actor.person.id },
  })
}

/**
 * The admin's Take over: the lock is theirs at once, and the previous holder's editor turns
 * read-only ("Eduardo took over editing"). Logged when it was taken from someone.
 */
export async function takeOverEditLock(actor: Actor, target: LockTarget): Promise<LockReply> {
  if (!can(actor.role, 'lock.take-over')) return peekEditLock(actor, target)
  const key = { recordType: target.type, recordId: target.id }
  const previous = await prisma.editLock.findUnique({ where: { recordType_recordId: key } })
  const from =
    previous && isLive(previous) && previous.holderId !== actor.person.id ? previous : null
  const now = new Date()
  const holder = await holderFields(actor)
  await prisma.editLock.upsert({
    where: { recordType_recordId: key },
    create: { ...key, ...holder, acquiredAt: now, heartbeatAt: now },
    update: { ...holder, acquiredAt: now, heartbeatAt: now, takenFromId: from?.holderId ?? null },
  })
  await touchPresence(actor.person.id)
  if (from) {
    await recordAudit(actor, {
      action: 'lock.takeover',
      record: { type: target.type, id: target.id, label: target.label },
      details: {
        from: from.holderName,
        fromRole: from.holderRole,
        ...(from.asUserName ? { fromAs: from.asUserName } : {}),
      },
    })
  }
  return { status: 'mine' }
}

/**
 * The refusal a save gets while someone else holds a live lock on the record (409, code
 * "editing"): an editor whose lock was taken over can't save over the admin. Several ids: any of
 * them (an artwork's save that changes which exhibitions it's in). Null when the save may go
 * ahead, including when nobody holds it (the version check is the safety net then).
 */
export async function editLockError(
  actor: Actor | null,
  type: LockRecordType,
  ids: string | string[],
): Promise<NextResponse | null> {
  const recordIds = Array.isArray(ids) ? ids : [ids]
  if (recordIds.length === 0) return null
  const lock = await prisma.editLock.findFirst({
    where: {
      recordType: type,
      recordId: { in: recordIds },
      heartbeatAt: { gte: expiryCutoff() },
      ...(actor ? { holderId: { not: actor.person.id } } : {}),
    },
  })
  if (!lock) return null
  return NextResponse.json(
    { error: editingMessage(lock.holderName, type), code: 'editing' },
    { status: 409 },
  )
}

/**
 * Every exhibition-changing route's guard: the Ready-to-publish lock (READY_STAGES: admins
 * only), then G3's editing lock (someone else is editing it).
 */
export async function exhibitionWriteError(
  actor: Actor | null,
  exhibition: { id: string; stage: string },
): Promise<NextResponse | null> {
  return (
    lockedExhibitionError(actor, exhibition.stage) ??
    (await editLockError(actor, 'exhibition', exhibition.id))
  )
}

/** `exhibitionWriteError` for a route that only has the exhibition's id. */
export async function requireUnlockedExhibition(
  exhibitionId: string,
): Promise<NextResponse | null> {
  const exhibition = await prisma.exhibition.findUnique({
    where: { id: exhibitionId },
    select: { id: true, stage: true },
  })
  if (!exhibition) return null
  return exhibitionWriteError(await getActor(), exhibition)
}

/** Release everything one person holds on these records (G6: an artist taken from a gallerist). */
export async function releaseLocksOf(
  holderId: string,
  records: { type: LockRecordType; ids: string[] }[],
) {
  await prisma.editLock.deleteMany({
    where: {
      holderId,
      OR: records
        .filter((r) => r.ids.length > 0)
        .map((r) => ({ recordType: r.type, recordId: { in: r.ids } })),
    },
  })
}

/* ---------------------------------- the version check ---------------------------------- */

/**
 * The version a form loaded, taken out of a save's body (so no route ever treats it as a field):
 * a number, or null when the save doesn't take part in the check (background writes, the 3D tools).
 */
export function takeEditVersion(body: Record<string, unknown>): number | null {
  const value = body.editVersion
  delete body.editVersion
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

/** A save refused because the record changed since the form loaded it (409, code "stale"). */
export const staleError = () =>
  NextResponse.json({ error: STALE_MESSAGE, code: 'stale' }, { status: 409 })

/** Prisma's "the row to update wasn't found" (the version moved on between the check and the write). */
export const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'

/* ------------------------------------- presence ------------------------------------- */

/** "Active now": the real person's last heartbeat. At most one write per 30 s per person. */
export async function touchPresence(userId: string) {
  const recent = new Date(Date.now() - 30_000)
  await prisma.user.updateMany({
    where: { id: userId, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: recent } }] },
    data: { lastSeenAt: new Date() },
  })
}

/* --------------------------------- badges in the lists --------------------------------- */

/**
 * The live locks on these records that someone other than `actor` holds, for the "Maria is
 * editing" badges: only on records the actor may see (an admin: all; a gallerist: hers and her
 * artists'; an artist: their own).
 */
export async function editingBadges(
  actor: Actor,
  type: LockRecordType,
  ids: string[],
): Promise<Record<string, LockHolder>> {
  const unique = [...new Set(ids)].slice(0, 500)
  if (unique.length === 0) return {}
  const locks = await prisma.editLock.findMany({
    where: {
      recordType: type,
      recordId: { in: unique },
      heartbeatAt: { gte: expiryCutoff() },
      holderId: { not: actor.person.id },
    },
  })
  if (locks.length === 0) return {}

  let visible: Set<string> | null = null
  if (actor.role !== 'admin') {
    const owners =
      actor.role === 'gallerist'
        ? (
            await prisma.user.findMany({
              where: galleristArtistsWhere(actor.id),
              select: { id: true },
            })
          ).map((u) => u.id)
        : [actor.as?.id ?? actor.id]
    const ownerSet = new Set(owners)
    const lockedIds = locks.map((l) => l.recordId)
    if (type === 'artist') {
      visible = new Set(lockedIds.filter((id) => ownerSet.has(id)))
    } else {
      const rows =
        type === 'exhibition'
          ? await prisma.exhibition.findMany({
              where: { id: { in: lockedIds } },
              select: { id: true, userId: true },
            })
          : await prisma.artwork.findMany({
              where: { id: { in: lockedIds } },
              select: { id: true, userId: true },
            })
      visible = new Set(rows.filter((r) => ownerSet.has(r.userId)).map((r) => r.id))
    }
  }

  const badges: Record<string, LockHolder> = {}
  for (const lock of locks) {
    if (visible && !visible.has(lock.recordId)) continue
    badges[lock.recordId] = holderOf(lock)
  }
  return badges
}
