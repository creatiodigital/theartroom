import type { StageEventSummary } from './overview'
import type { DisplayStage, Stage } from './stages'

/**
 * The line under a stage chip (gallerist-home.dc.html, exhibitions-*.dc.html), in the gallery's
 * time: "Sent back by Eduardo · 30 Nov", "Marked ready 28 Nov · The Art Room publishes it",
 * "Published 12 Nov", "Edited 2 hours ago". Pure: the server pages and the client lists say the same.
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

/** When it was last marked ready (the first flow's Submitted counts), or null. */
const markedReadyAt = (row: Pick<LineInput, 'stageChangedAt'>, now: Date) =>
  row.stageChangedAt ? shortDay(row.stageChangedAt, now) : null

/** The studio's and the gallerist's line. */
export function galleristStageLine(row: LineInput, now = new Date()): string {
  const since = markedReadyAt(row, now)
  switch (row.display) {
    case 'ready':
    case 'republish':
      return since
        ? `Marked ready ${since} · The Art Room publishes it`
        : 'Marked ready · The Art Room publishes it'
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
  const since = markedReadyAt(row, now)
  switch (row.display) {
    case 'ready':
    case 'republish':
      return since ? `Marked ready ${since}` : 'Marked ready'
    case 'published':
      return row.publishedAt ? `Published ${shortDay(row.publishedAt, now)}` : 'Published'
    default:
      if (isSentBack(row) && row.lastEvent) return `Sent back ${shortDay(row.lastEvent.at, now)}`
      return `Edited ${ago(row.updatedAt, now)}`
  }
}

/** The status trail: Draft, Ready to publish (or re-publish), Published. */
export function stageTrail(
  row: Pick<LineInput, 'display'> & { events: StageEventSummary[] },
  now = new Date(),
): { label: string; state: 'done' | 'current' | 'future'; when?: string | null }[] {
  const at = row.display === 'draft' ? 0 : row.display === 'published' ? 2 : 1
  const lastReady = [...row.events]
    .reverse()
    .find((e) => e.kind === 'mark-ready' || e.kind === 'submit')
  const lastPublish = [...row.events].reverse().find((e) => e.kind === 'publish')
  const steps = [
    { label: 'Draft', when: null },
    {
      label: row.display === 'republish' ? 'Ready to re-publish' : 'Ready to publish',
      when: lastReady ? shortDay(lastReady.at, now) : null,
    },
    { label: 'Published', when: lastPublish ? shortDay(lastPublish.at, now) : null },
  ]
  return steps.map((step, i) => ({
    ...step,
    state: i < at ? 'done' : i === at ? 'current' : 'future',
  }))
}
