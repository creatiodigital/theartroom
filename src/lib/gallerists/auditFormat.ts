import { AUDIT_ACTIONS, AUDIT_GROUPS, type AuditGroup } from './auditCatalog'
import { STAGE_NAMES, isStage } from './stages'

/**
 * How the audit log reads (audit-log.dc.html): pure, so the admin page and its CSV say the same.
 */

export const RECORD_TYPE_LABELS = {
  artist: 'Artist',
  artwork: 'Artwork',
  exhibition: 'Exhibition',
  gallerist: 'Gallerist',
  newsletter: 'Newsletter',
} as const

export type AuditRecordFilter = keyof typeof RECORD_TYPE_LABELS

export const AUDIT_WHEN = {
  day: { label: 'Last 24 hours', days: 1 },
  week: { label: 'Last 7 days', days: 7 },
  month: { label: 'Last 30 days', days: 30 },
  all: { label: 'All time', days: null },
} as const

export type AuditWhen = keyof typeof AUDIT_WHEN

export type AuditEventLike = {
  action: string
  recordType: string | null
  recordLabel: string | null
  details: unknown
}

export const actionLabel = (action: string) =>
  action in AUDIT_ACTIONS ? AUDIT_ACTIONS[action as keyof typeof AUDIT_ACTIONS].label : action

export const actionGroupOf = (action: string): AuditGroup | null =>
  action in AUDIT_ACTIONS ? AUDIT_ACTIONS[action as keyof typeof AUDIT_ACTIONS].group : null

/** The actions of one filter group. */
export const actionsInGroup = (group: AuditGroup) =>
  Object.entries(AUDIT_ACTIONS)
    .filter(([, value]) => value.group === group)
    .map(([key]) => key)

export const groupLabel = (group: AuditGroup) => AUDIT_GROUPS[group]

/** "Exhibition · Salt and Silence". */
export function recordText(event: AuditEventLike): string {
  const type =
    event.recordType && event.recordType in RECORD_TYPE_LABELS
      ? RECORD_TYPE_LABELS[event.recordType as AuditRecordFilter]
      : event.recordType
  return [type, event.recordLabel].filter(Boolean).join(' · ')
}

const FIELD_LABELS: Record<string, string> = {
  mainTitle: 'title',
  shortDescription: 'short description',
  description: 'description',
  url: 'address',
  featuredImageUrl: 'featured image',
  bannerUrl: 'banner',
  startDate: 'start date',
  endDate: 'end date',
  secondLanguage: 'second language',
  secondLanguageVisible: 'second language shown',
  name: 'first name',
  lastName: 'last name',
  handler: 'handler',
  biography: 'biography',
  email: 'email',
  published: 'published',
  isFeatured: 'featured',
  userType: 'role',
  title: 'title',
  imageUrl: 'image',
  unique: 'sell as unique piece',
}

const fieldLabel = (key: string) =>
  FIELD_LABELS[key] ??
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim()

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/**
 * The Details column: what changed, in a few words. Never a value, only names and notes, except a
 * price's old and new amount (docs/price-lock P1).
 */
export function detailsText(event: AuditEventLike): string {
  const details = asRecord(event.details)
  const parts: string[] = []
  if (Array.isArray(details.fields)) {
    const fields = (details.fields as unknown[]).filter((f): f is string => typeof f === 'string')
    if (fields.length > 0) {
      const shown = fields.slice(0, 4).map(fieldLabel)
      const more = fields.length > 4 ? ` and ${fields.length - 4} more` : ''
      const text = `${shown.join(', ')}${more}`
      parts.push(text.charAt(0).toUpperCase() + text.slice(1))
    }
  }
  if (typeof details.what === 'string') {
    parts.push(details.what === 'image' ? 'Artwork image' : details.what)
  }
  if (details.via === 'batch') parts.push('Several at once')
  if (details.via === 'upload-link') parts.push('Through an upload link')
  if (details.via === 'order') parts.push('From an order')
  if (typeof details.sentTo === 'string') parts.push(`To ${details.sentTo}`)
  if (details.linked === true) parts.push('Linked to the existing account')
  if (details.resent === true) parts.push('Sent again')
  if (typeof details.artists === 'number') {
    parts.push(
      details.artists === 0
        ? 'No artists to give back'
        : `${details.artists} ${details.artists === 1 ? 'artist' : 'artists'} back with The Art Room`,
    )
  }
  // docs/newsletter N5: a count, never an address.
  if (typeof details.subscribers === 'number') {
    parts.push(`${details.subscribers} ${details.subscribers === 1 ? 'person' : 'people'}`)
  }
  if (typeof details.enabled === 'boolean') parts.push(details.enabled ? 'Link on' : 'Link off')
  if (typeof details.shown === 'boolean') parts.push(details.shown ? 'Room shown' : 'Room hidden')
  if (typeof details.switchedFrom === 'string') parts.push(`Was viewing as ${details.switchedFrom}`)
  if (details.managedBy === 'creator') parts.push('Managed by its creator')
  if (typeof details.from === 'string' && typeof details.to === 'string') {
    const name = (value: string) => (isStage(value) ? STAGE_NAMES[value] : value)
    parts.push(`${name(details.from)} → ${name(details.to)}`)
  }
  if (typeof details.from === 'string' && details.to === undefined) {
    // A takeover (G3): whom the editing was taken from.
    const as = typeof details.fromAs === 'string' ? ` (as ${details.fromAs})` : ''
    parts.push(`From ${details.from}${as}`)
  }
  // docs/gallerist-cut: "Cut 15% → 20%", "Cut 20% → no cut set"; whose artist, on a cut change.
  if (typeof details.cut === 'string') parts.push(`Cut ${details.cut}`)
  if (typeof details.originalsCut === 'string') parts.push(`Originals cut ${details.originalsCut}`)
  if (typeof details.cutGallerist === 'string') parts.push(`Gallerist ${details.cutGallerist}`)
  if (typeof details.cutEnabled === 'boolean') {
    parts.push(details.cutEnabled ? 'Cut on' : 'Cut off')
  }
  // GC4, Mark paid: "November 2026 statement · €104.70 · SEPA transfer · Ref ML-2026-11 · Invoice 14".
  if (typeof details.statement === 'string') parts.push(`${details.statement} statement`)
  if (typeof details.amount === 'string') parts.push(details.amount)
  if (typeof details.method === 'string') parts.push(details.method)
  if (typeof details.reference === 'string') parts.push(`Ref ${details.reference}`)
  if (typeof details.invoiceNumber === 'string') parts.push(`Invoice ${details.invoiceNumber}`)
  if (typeof details.fileName === 'string') parts.push(details.fileName)
  if (typeof details.size === 'string') parts.push(details.size)
  // docs/price-lock: "Large · Price €80.00 → €120.00".
  if (typeof details.variant === 'string') parts.push(details.variant)
  if (typeof details.price === 'string') parts.push(`Price ${details.price}`)
  // docs/unique-sales UQ2: "Commission on originals not set → 40% · Buy original cap €2,000 → €2,500".
  if (typeof details.originalsCommission === 'string') {
    parts.push(`Commission on originals ${details.originalsCommission}`)
  }
  if (typeof details.buyNowCap === 'string') parts.push(`Buy original cap ${details.buyNowCap}`)
  // UQ16, the launch switch: "Originals on sale off → on".
  if (typeof details.originalsOnSale === 'string') {
    parts.push(`Originals on sale ${details.originalsOnSale}`)
  }
  if (typeof details.originalsInsurance === 'string') {
    parts.push(`Insurance on originals ${details.originalsInsurance}`)
  }
  if (typeof details.bankAccount === 'string') parts.push(`Bank account ${details.bankAccount}`)
  // docs/unique-sales UQ11: a sale's reference and where it went, never its buyer.
  if (typeof details.sale === 'string') parts.push(details.sale)
  if (typeof details.note === 'string' && details.note.trim()) {
    const note = details.note.trim()
    parts.push(`“${note.length > 80 ? `${note.slice(0, 77)}…` : note}”`)
  }
  return parts.join(' · ')
}
