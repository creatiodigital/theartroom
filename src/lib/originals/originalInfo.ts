/**
 * The "Original received" card's facts (docs/gallerists G5, originals-states §1). Pure and
 * client-safe: never the master's address, only what it is.
 */
export type OriginalInfo = {
  /** Null for a master from before G5 (no name was kept). */
  fileName: string | null
  width: number
  height: number
  sizeBytes: number | null
  uploadedAt: string | null
  uploadedByName: string | null
}

const longDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso),
  )

/** "9450 × 6750 px · 182.4 MB · uploaded by Lucía Ferrer, 30 Nov 2026". */
export const originalLine = (original: OriginalInfo) =>
  [
    `${original.width} × ${original.height} px`,
    original.sizeBytes ? `${(original.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : null,
    original.uploadedByName && original.uploadedAt
      ? `uploaded by ${original.uploadedByName}, ${longDay(original.uploadedAt)}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

/** "30 Nov" (the link's lines). */
export const dayMonth = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))
