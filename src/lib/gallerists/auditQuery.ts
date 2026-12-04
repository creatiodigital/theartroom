import type { Prisma } from '@/generated/prisma/client'
import prisma from '@/lib/prisma'

import { AUDIT_GROUPS, type AuditGroup } from './auditCatalog'
import {
  AUDIT_WHEN,
  RECORD_TYPE_LABELS,
  actionsInGroup,
  type AuditRecordFilter,
  type AuditWhen,
} from './auditFormat'

/** The audit log page's filters (audit-log.dc.html), from its address. */
export type AuditFilters = {
  /** An actor id, or null = Everyone. */
  who: string | null
  group: AuditGroup | null
  record: AuditRecordFilter | null
  when: AuditWhen
  /** Search in the record names. */
  q: string
  /** Only what someone did while viewing as another account. */
  impersonated: boolean
}

type Params = Record<string, string | string[] | undefined>
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

export function parseAuditFilters(params: Params): AuditFilters {
  const group = one(params.action)
  const record = one(params.record)
  const when = one(params.when)
  return {
    who: one(params.who) || null,
    group: group && group in AUDIT_GROUPS ? (group as AuditGroup) : null,
    record: record && record in RECORD_TYPE_LABELS ? (record as AuditRecordFilter) : null,
    when: when && when in AUDIT_WHEN ? (when as AuditWhen) : 'week',
    q: (one(params.q) ?? '').trim().slice(0, 100),
    impersonated: one(params.impersonated) === '1',
  }
}

export function auditWhere(filters: AuditFilters, now = new Date()): Prisma.AuditEventWhereInput {
  const days = AUDIT_WHEN[filters.when].days
  return {
    ...(filters.who && { actorId: filters.who }),
    ...(filters.group && { action: { in: actionsInGroup(filters.group) } }),
    ...(filters.record && { recordType: filters.record }),
    ...(days !== null && { createdAt: { gte: new Date(now.getTime() - days * 86_400_000) } }),
    ...(filters.q && { recordLabel: { contains: filters.q, mode: 'insensitive' as const } }),
    ...(filters.impersonated && { asUserId: { not: null } }),
  }
}

export const AUDIT_EVENT_SELECT = {
  id: true,
  createdAt: true,
  actorId: true,
  actorName: true,
  actorRole: true,
  asUserId: true,
  asUserName: true,
  action: true,
  recordType: true,
  recordId: true,
  recordLabel: true,
  details: true,
} as const

export type AuditEventRow = Prisma.AuditEventGetPayload<{ select: typeof AUDIT_EVENT_SELECT }>

/**
 * When each impersonation in `rows` ended ("Ended 10:14" under "Impersonation started"): the first
 * end by the same person, of the same account, after the start.
 */
export async function impersonationEnds(rows: AuditEventRow[]): Promise<Map<string, Date>> {
  const starts = rows.filter((r) => r.action === 'impersonation.start' && r.actorId && r.recordId)
  const ends = new Map<string, Date>()
  if (starts.length === 0) return ends
  const candidates = await prisma.auditEvent.findMany({
    where: {
      action: 'impersonation.end',
      OR: starts.map((s) => ({
        actorId: s.actorId,
        recordId: s.recordId,
        createdAt: { gte: s.createdAt },
      })),
    },
    select: { actorId: true, recordId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })
  for (const start of starts) {
    const end = candidates.find(
      (c) =>
        c.actorId === start.actorId &&
        c.recordId === start.recordId &&
        c.createdAt >= start.createdAt,
    )
    if (end) ends.set(start.id, end.createdAt)
  }
  return ends
}

/** Everyone who appears in the log, for the Who filter. */
export async function auditActors(): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.auditEvent.findMany({
    where: { actorId: { not: null } },
    distinct: ['actorId'],
    select: { actorId: true, actorName: true },
    orderBy: { actorName: 'asc' },
  })
  return rows.map((r) => ({ id: r.actorId as string, name: r.actorName }))
}
