'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import c from 'classnames'

import { AdminSelect } from '@/components/admin/ui/AdminSelect'
import { Panel } from '@/components/admin/ui/Panel'
import { initialsOf } from '@/components/admin/ui/initials'
import { TakeOverModal } from '@/components/gallerist/locks/TakeOverModal'
import locks from '@/components/gallerist/locks/locks.module.scss'
import { Button } from '@/components/ui/Button'
import type { ActiveNow, ActivePerson, ActiveRecord } from '@/lib/gallerists/activeNow'
import {
  LOCK_RECORD_NOUN,
  PRESENCE_HEARTBEAT_SECONDS,
  activeAgo,
  clockTime,
  type LockHolder,
} from '@/lib/gallerists/locks'

import styles from './ActiveNowPanel.module.scss'

const ROLE_LABEL: Record<ActivePerson['role'], string> = {
  admin: 'Admin',
  gallerist: 'Gallerist',
  artist: 'Artist',
}

type Filter = '' | ActivePerson['role']

/** One line per record someone is editing, or one "Browsing" line per person. */
type Line = { person: ActivePerson; record: ActiveRecord | null }

const linesOf = (people: ActivePerson[]): Line[] =>
  people.flatMap((person): Line[] =>
    person.editing.length > 0
      ? person.editing.map((record) => ({ person, record }))
      : [{ person, record: null }],
  )

const holderOf = (person: ActivePerson, record: ActiveRecord): LockHolder => ({
  name: person.name,
  firstName: person.name.split(/\s+/)[0] ?? person.name,
  role: person.role,
  asName: record.asName,
  since: record.since,
  activeAt: person.lastSeenAt,
})

/**
 * Active now (docs/gallerists G3, lock-states.dc.html §6): who had a signed-in page open lately
 * and what they're editing, with Take over. Online = a heartbeat in the last 2 minutes. Refreshed
 * every minute.
 */
export function ActiveNowPanel() {
  const router = useRouter()
  const [data, setData] = useState<ActiveNow | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('')
  const [taking, setTaking] = useState<Line | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/active-now')
      if (!response.ok) throw new Error()
      setData((await response.json()) as ActiveNow)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), PRESENCE_HEARTBEAT_SECONDS * 1000)
    return () => window.clearInterval(timer)
  }, [load])

  const takeOver = async (line: Line) => {
    if (!line.record) return
    setBusy(true)
    try {
      const response = await fetch('/api/locks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordType: line.record.recordType,
          recordId: line.record.recordId,
          action: 'take-over',
        }),
      })
      setTaking(null)
      // Straight to the editor, where the lock is now the admin's; a profile is edited as the
      // artist, so it stays here.
      if (response.ok && line.record.href) router.push(line.record.href)
      else void load()
    } finally {
      setBusy(false)
    }
  }

  const people = (data?.people ?? []).filter((p) => !filter || p.role === filter)
  const lines = linesOf(people)
  const online = data?.onlineCount ?? 0

  return (
    <Panel
      title="Active now"
      subtitle={data ? (online === 1 ? '1 person online' : `${online} people online`) : 'Loading…'}
      action={
        <AdminSelect
          label="Who"
          hideLabel
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          minWidth={150}
        >
          <option value="">Everyone</option>
          <option value="gallerist">Gallerists</option>
          <option value="artist">Artists</option>
          <option value="admin">Admins</option>
        </AdminSelect>
      }
    >
      {failed && !data ? (
        <p className={styles.empty}>Couldn’t load who is online. It tries again in a minute.</p>
      ) : data && lines.length === 0 ? (
        <p className={styles.empty}>Nobody else is online.</p>
      ) : (
        <ul className={styles.list}>
          {lines.map((line) => {
            const { person, record } = line
            return (
              <li
                key={`${person.id}-${record?.recordType ?? 'browsing'}-${record?.recordId ?? ''}`}
                className={styles.row}
              >
                <span aria-hidden className={styles.avatar}>
                  {initialsOf(person.name)}
                  {person.online && <span className={styles.online} />}
                </span>
                <span className={styles.text}>
                  <span className={styles.who}>
                    {person.name}
                    {record?.asName ? ` as ${record.asName}` : ''}{' '}
                    <span className={styles.role}>
                      · {record?.asName ? 'Impersonating' : ROLE_LABEL[person.role]}
                    </span>
                    {person.online && <span className="sr-only">, online</span>}
                  </span>
                  <span className={styles.what}>
                    {record ? (
                      <>
                        Editing <strong>{record.label}</strong> ·{' '}
                        {LOCK_RECORD_NOUN[record.recordType]} · since {clockTime(record.since)}
                      </>
                    ) : (
                      <>Browsing, not editing · active {activeAgo(person.lastSeenAt)}</>
                    )}
                  </span>
                </span>
                {record && (
                  <Button
                    variant="bare"
                    font="dashboard"
                    className={c(locks.button, styles.takeOver)}
                    onClick={() => setTaking(line)}
                  >
                    Take over
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {taking?.record && (
        <TakeOverModal
          holder={holderOf(taking.person, taking.record)}
          recordType={taking.record.recordType}
          recordLabel={taking.record.label}
          busy={busy}
          onCancel={() => setTaking(null)}
          onConfirm={() => void takeOver(taking)}
        />
      )}
    </Panel>
  )
}
