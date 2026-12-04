import { NextResponse, type NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { actionLabel, detailsText, recordText } from '@/lib/gallerists/auditFormat'
import { AUDIT_EVENT_SELECT, auditWhere, parseAuditFilters } from '@/lib/gallerists/auditQuery'
import { csvField, csvTextField } from '@/lib/csv'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** The most one export holds; narrow the filters for more. */
const MAX_ROWS = 10_000

/**
 * GET /api/admin/audit/export?<the page's filters> — the audit log as CSV (audit-log.dc.html,
 * "Export CSV"). Admin only. UTF-8 with a BOM so Excel keeps the accents (as the sales CSV).
 */
export async function GET(request: NextRequest) {
  const { error } = await requirePermission('audit.view')
  if (error) return error

  const filters = parseAuditFilters(Object.fromEntries(request.nextUrl.searchParams))
  const events = await prisma.auditEvent.findMany({
    where: auditWhere(filters),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_ROWS,
    select: AUDIT_EVENT_SELECT,
  })

  const header = ['When (UTC)', 'Who', 'Role', 'As', 'Action', 'Record', 'Details']
  const lines = events.map((event) =>
    [
      csvField(event.createdAt.toISOString()),
      csvTextField(event.actorName),
      csvTextField(event.actorRole),
      csvTextField(event.asUserName ?? ''),
      csvTextField(actionLabel(event.action)),
      csvTextField(recordText(event)),
      csvTextField(detailsText(event)),
    ].join(','),
  )
  const body = `﻿${[header.join(','), ...lines].join('\r\n')}\r\n`
  const day = new Date().toISOString().slice(0, 10)
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="audit-log-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
