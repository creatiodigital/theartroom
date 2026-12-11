import type { Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'

import { actedAs, type Actor } from './actor'
import type { AuditAction } from './auditCatalog'

/**
 * The audit log (docs/gallerists G1, audit-log.dc.html): who changed what, and as whom. Admin-only
 * to read (Team › Audit log). The writer; the list of actions is ./auditCatalog.
 */

export { AUDIT_ACTIONS, AUDIT_GROUPS, type AuditAction, type AuditGroup } from './auditCatalog'

export type AuditRecordType = 'artist' | 'artwork' | 'exhibition' | 'gallerist' | 'newsletter'

export type AuditEventInput = {
  action: AuditAction
  record?: { type: AuditRecordType; id: string; label?: string | null }
  /** What changed: field names, from → to, a note, a file name. Never a secret or a file URL. */
  details?: Prisma.InputJsonValue
}

type AuditOptions = {
  /**
   * Skip the event when the same person (as the same account) already logged the same action on
   * the same record this many minutes ago: one "Updated" per editing session, not one per save.
   */
  coalesceMinutes?: number
  /**
   * Throw when the event can't be written. For the actions that must be logged before they happen
   * (an original's download link, G5). Otherwise a failed write is reported and the action goes on.
   */
  strict?: boolean
}

/** One row: the real person (+ whom they viewed as) did `action` on `record`. */
export async function recordAudit(
  actor: Actor | null,
  event: AuditEventInput,
  options: AuditOptions = {},
): Promise<void> {
  try {
    // The real person, and whom they acted as (an admin viewing as a gallerist: her, or one of
    // her artists via her).
    const person = actor?.person ?? null
    const as = actor ? actedAs(actor) : null

    if (options.coalesceMinutes && person && event.record) {
      const recent = await prisma.auditEvent.findFirst({
        where: {
          actorId: person.id,
          asUserId: as?.id ?? null,
          action: event.action,
          recordType: event.record.type,
          recordId: event.record.id,
          createdAt: { gte: new Date(Date.now() - options.coalesceMinutes * 60_000) },
        },
        select: { id: true },
      })
      if (recent) return
    }

    // The full name, as it is now: the session only carries the first one.
    const record = person
      ? await prisma.user.findUnique({
          where: { id: person.id },
          select: { name: true, lastName: true },
        })
      : null

    await prisma.auditEvent.create({
      data: {
        actorId: person?.id ?? null,
        actorName: record ? `${record.name} ${record.lastName}`.trim() : (person?.name ?? 'System'),
        actorRole: person?.role ?? 'system',
        asUserId: as?.id ?? null,
        asUserName: as?.name ?? null,
        action: event.action,
        recordType: event.record?.type ?? null,
        recordId: event.record?.id ?? null,
        recordLabel: event.record?.label ?? null,
        details: event.details,
      },
    })
  } catch (error) {
    if (options.strict) throw error
    // Never the details: they can name what was changed.
    console.error(
      '[audit] could not record',
      event.action,
      error instanceof Error ? error.name : 'unknown',
    )
  }
}

/** The changed fields of a body, for an "Updated" event's details: names only, never values. */
export const changedFields = (body: Record<string, unknown>, ignore: readonly string[] = []) =>
  Object.keys(body).filter((key) => !ignore.includes(key))

/** Minutes within which repeated saves of one record are one "Updated" event. */
export const EDIT_COALESCE_MINUTES = 10
