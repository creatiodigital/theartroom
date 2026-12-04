import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AuditLog, type AuditLogRow } from '@/components/admin/team/AuditLog'
import { getActor } from '@/lib/gallerists/actor'
import { actionLabel, detailsText, recordText } from '@/lib/gallerists/auditFormat'
import {
  AUDIT_EVENT_SELECT,
  auditActors,
  auditWhere,
  impersonationEnds,
  parseAuditFilters,
} from '@/lib/gallerists/auditQuery'
import { can } from '@/lib/gallerists/permissions'
import { receivedLabel } from '@/lib/feedback/receivedLabel'
import prisma from '@/lib/prisma'

export const metadata: Metadata = {
  title: { absolute: 'Audit log — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const time = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)

/**
 * Admin · Team › Audit log (docs/gallerists G1, audit-log.dc.html): everything that changes, who
 * did it and as whom, newest first. Admin only: the proxy lets only admins into /admin, and this
 * page asks the permissions module again before reading anything.
 */
export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const actor = await getActor()
  if (!actor || !can(actor.role, 'audit.view')) notFound()

  const params = await searchParams
  const filters = parseAuditFilters(params)
  const where = auditWhere(filters)
  const pageParam = Array.isArray(params.page) ? params.page[0] : params.page

  const [total, actors] = await Promise.all([prisma.auditEvent.count({ where }), auditActors()])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const current = Math.min(pages, Math.max(1, Number.parseInt(pageParam ?? '1', 10) || 1))

  const events = await prisma.auditEvent.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (current - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: AUDIT_EVENT_SELECT,
  })
  const ends = await impersonationEnds(events)

  const now = new Date()
  const rows: AuditLogRow[] = events.map((event) => {
    const ended = ends.get(event.id)
    return {
      id: event.id,
      when: receivedLabel(event.createdAt, now),
      who: event.actorName,
      role: event.actorRole,
      as: event.asUserName,
      action: actionLabel(event.action),
      record: recordText(event),
      details: [detailsText(event), ended ? `Ended ${time(ended)}` : '']
        .filter(Boolean)
        .join(' · '),
    }
  })

  return (
    <AuditLog
      rows={rows}
      filters={filters}
      actors={actors}
      total={total}
      page={current}
      pages={pages}
      first={(current - 1) * PAGE_SIZE + 1}
    />
  )
}
