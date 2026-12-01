'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DownloadSimple } from '@phosphor-icons/react'

import { AdminCheckbox } from '@/components/admin/ui/AdminCheckbox'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { DataTable } from '@/components/admin/ui/DataTable'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { SearchField } from '@/components/admin/ui/SearchField'
import { initialsOf } from '@/components/admin/ui/initials'
import { AUDIT_GROUPS } from '@/lib/gallerists/auditCatalog'
import { AUDIT_WHEN, RECORD_TYPE_LABELS } from '@/lib/gallerists/auditFormat'
import type { AuditFilters } from '@/lib/gallerists/auditQuery'

import styles from './AuditLog.module.scss'

const PAGE_PATH = '/admin/audit-log'

/** One event, as the server page hands it over (plain strings). */
export type AuditLogRow = {
  id: string
  /** "Today, 11:06" (Europe/Madrid). */
  when: string
  /** The real person. */
  who: string
  role: string
  /** Whom they were viewing as, or null. */
  as: string | null
  action: string
  /** "Exhibition · Salt and Silence". */
  record: string
  details: string
}

type AuditLogProps = {
  rows: AuditLogRow[]
  filters: AuditFilters
  actors: { id: string; name: string }[]
  total: number
  page: number
  pages: number
  /** The first row's number on this page (1-based). */
  first: number
}

const query = (filters: AuditFilters, page = 1) => {
  const params = new URLSearchParams()
  if (filters.who) params.set('who', filters.who)
  if (filters.group) params.set('action', filters.group)
  if (filters.record) params.set('record', filters.record)
  if (filters.when !== 'week') params.set('when', filters.when)
  if (filters.q) params.set('q', filters.q)
  if (filters.impersonated) params.set('impersonated', '1')
  if (page > 1) params.set('page', String(page))
  return params.toString()
}

const hrefFor = (filters: AuditFilters, page = 1) => {
  const q = query(filters, page)
  return q ? `${PAGE_PATH}?${q}` : PAGE_PATH
}

const eventsCount = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`

/**
 * Admin · Team › Audit log (docs/gallerists G1, audit-log.dc.html). Who = the real person; when
 * they acted as someone else, the red "as …" line names that account. The list and its filters
 * live in the address, so a filtered view can be shared or reloaded.
 */
export function AuditLog({ rows, filters, actors, total, page, pages, first }: AuditLogProps) {
  const router = useRouter()
  const [search, setSearch] = useState(filters.q)

  const apply = useCallback(
    (next: Partial<AuditFilters>) =>
      router.replace(hrefFor({ ...filters, ...next }), { scroll: false }),
    [router, filters],
  )

  // The search box applies itself a moment after typing stops.
  useEffect(() => {
    if (search.trim() === filters.q) return
    const timer = setTimeout(() => apply({ q: search.trim() }), 400)
    return () => clearTimeout(timer)
  }, [search, filters.q, apply])

  const exportQuery = query(filters)

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Team"
        title="Audit log"
        description="Everything that changes, who did it and as whom. Only admins can see this."
        actions={
          <a
            href={`/api/admin/audit/export${exportQuery ? `?${exportQuery}` : ''}`}
            className={styles.export}
          >
            <DownloadSimple size={16} weight="light" aria-hidden />
            Export CSV
          </a>
        }
      />

      <ListPanel
        label="Audit log"
        toolbar={
          <div className={styles.filters}>
            <AdminSelect
              label="Who"
              value={filters.who ?? ''}
              onChange={(value) => apply({ who: value || null })}
              minWidth={160}
            >
              <option value="">Everyone</option>
              {actors.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.name}
                </option>
              ))}
            </AdminSelect>
            <AdminSelect
              label="Action"
              value={filters.group ?? ''}
              onChange={(value) =>
                apply({ group: value ? (value as AuditFilters['group']) : null })
              }
              minWidth={170}
            >
              <option value="">All actions</option>
              {Object.entries(AUDIT_GROUPS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </AdminSelect>
            <AdminSelect
              label="Record"
              value={filters.record ?? ''}
              onChange={(value) =>
                apply({ record: value ? (value as AuditFilters['record']) : null })
              }
              minWidth={140}
            >
              <option value="">All records</option>
              {Object.entries(RECORD_TYPE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </AdminSelect>
            <AdminSelect
              label="When"
              value={filters.when}
              onChange={(value) => apply({ when: value as AuditFilters['when'] })}
              minWidth={140}
            >
              {Object.entries(AUDIT_WHEN).map(([id, { label }]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </AdminSelect>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search records"
              label="Search records"
            />
            <AdminCheckbox
              id="audit-impersonated"
              label="Only impersonated actions"
              checked={filters.impersonated}
              onChange={(checked) => apply({ impersonated: checked })}
            />
          </div>
        }
        count={eventsCount(total)}
        footnote="Who = the real person. When they acted as someone else, the red “as …” line names the impersonated account."
      >
        {rows.length === 0 ? (
          <EmptyState title="Nothing here" text="No event matches these filters." />
        ) : (
          <DataTable className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={styles.whenHead}>
                  When
                </th>
                <th scope="col" className={styles.whoHead}>
                  Who
                </th>
                <th scope="col">Action</th>
                <th scope="col">Record</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className={styles.cellWhen}>{row.when}</td>
                  <td>
                    <span className={styles.who}>
                      <span aria-hidden className={styles.avatar}>
                        {initialsOf(row.who)}
                      </span>
                      <span className={styles.whoText}>
                        <span className={styles.whoName}>{row.who}</span>
                        {row.as && <span className={styles.as}>as {row.as}</span>}
                      </span>
                    </span>
                  </td>
                  <td className={styles.cellAction}>{row.action}</td>
                  <td className={styles.cellRecord}>{row.record}</td>
                  <td className={styles.cellDetails}>{row.details}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}

        {total > 0 && (
          <nav aria-label="Audit log pages" className={styles.pager}>
            <span className={styles.pagerStatus}>
              {first}–{first + rows.length - 1} of {total}
            </span>
            <span className={styles.pagerLinks}>
              {page > 1 ? (
                <Link href={hrefFor(filters, page - 1)} className={styles.pagerLink}>
                  ← Newer
                </Link>
              ) : (
                <span className={styles.pagerOff}>← Newer</span>
              )}
              {page < pages ? (
                <Link href={hrefFor(filters, page + 1)} className={styles.pagerLink}>
                  Older →
                </Link>
              ) : (
                <span className={styles.pagerOff}>Older →</span>
              )}
            </span>
          </nav>
        )}
      </ListPanel>
    </div>
  )
}
