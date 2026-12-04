import type { StageEventSummary } from './overview'
import type { DisplayStage, Stage } from './stages'

/**
 * The line under a stage chip (gallerist-home.dc.html, exhibitions-*.dc.html), in the gallery's
 * time: "Sent back by Eduardo · 30 Nov", "Submitted 28 Nov · waiting for review", "Published 12
 * Nov", "Edited 2 hours ago". Pure: the server pages and the client lists say the same.
 */
const ZONE = 'Europe/Madrid'

export const shortDay = (iso: string, now = new Date()) => {
  const date = new Date(iso)
  const sameYear =
    new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric' }).format(date) ===
    new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric' }).format(now)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

/** "2 hours ago", "yesterday", "3 days ago", else the day. */
export function ago(iso: string, now = new Date()): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000)
  if (minutes < 2) return 'just now'
  if (minutes < 60) return `${minutes} minutes ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return `on ${shortDay(iso, now)}`
}

const firstName = (full: string) => full.split(' ')[0] || full

type LineInput = {
  stage: Stage
  display: DisplayStage
  stageChangedAt: string | null
  publishedAt: string | null
  updatedAt: string
  lastEvent: StageEventSummary | null
}

/** Sent back and not touched since: the draft still waits for her changes. */
export const isSentBack = (row: Pick<LineInput, 'stage' | 'lastEvent'>) =>
  row.stage === 'draft' && row.lastEvent?.kind === 'send-back'

/** The gallerist's line. */
export function galleristStageLine(row: LineInput, now = new Date()): string {
  const since = row.stageChangedAt ? shortDay(row.stageChangedAt, now) : null
  switch (row.display) {
    case 'submitted':
      return since ? `Submitted ${since} · waiting for review` : 'Waiting for review'
    case 'in_production':
      return 'Waiting for production: 3D optimization, light baking'
    case 'ready':
      return 'Ready. The Art Room will publish it soon'
    case 'published':
      return row.publishedAt ? `Published ${shortDay(row.publishedAt, now)}` : 'Published'
    default:
      if (isSentBack(row) && row.lastEvent) {
        return `Sent back by ${firstName(row.lastEvent.byName)} · ${shortDay(row.lastEvent.at, now)}`
      }
      return `Edited ${ago(row.updatedAt, now)}`
  }
}

/** The admin's line (exhibitions-admin.dc.html). */
export function adminStageLine(row: LineInput, now = new Date()): string {
  const since = row.stageChangedAt ? shortDay(row.stageChangedAt, now) : null
  switch (row.display) {
    case 'submitted':
      return since ? `Submitted ${since}` : 'Submitted'
    case 'in_production':
      return since ? `In production since ${since}` : 'In production'
    case 'ready':
      return since ? `Ready since ${since}` : 'Ready'
    case 'published':
      return row.publishedAt ? `Published ${shortDay(row.publishedAt, now)}` : 'Published'
    default:
      if (isSentBack(row) && row.lastEvent) return `Sent back ${shortDay(row.lastEvent.at, now)}`
      return `Edited ${ago(row.updatedAt, now)}`
  }
}

/** The status trail (review-submitted.dc.html): Draft, Submitted, In production, Ready, Published. */
export function stageTrail(
  row: Pick<LineInput, 'display'> & { events: StageEventSummary[] },
  now = new Date(),
): { label: string; state: 'done' | 'current' | 'future'; when?: string | null }[] {
  const order: DisplayStage[] = ['draft', 'submitted', 'in_production', 'ready', 'published']
  const at = order.indexOf(row.display)
  const lastOf = (kind: string) => [...row.events].reverse().find((e) => e.kind === kind)
  const when: Partial<Record<DisplayStage, string | null>> = {
    submitted: lastOf('submit') ? shortDay(lastOf('submit')!.at, now) : null,
    in_production: lastOf('approve') ? shortDay(lastOf('approve')!.at, now) : null,
    ready: lastOf('ready') ? shortDay(lastOf('ready')!.at, now) : null,
  }
  const labels: Record<DisplayStage, string> = {
    draft: 'Draft',
    submitted: 'Submitted',
    in_production: 'In production',
    ready: 'Ready',
    published: 'Published',
  }
  return order.map((stage, i) => ({
    label: labels[stage],
    state: i < at ? 'done' : i === at ? 'current' : 'future',
    when: when[stage] ?? null,
  }))
}
