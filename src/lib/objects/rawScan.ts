/**
 * A raw 3D scan (docs/gallerists G4, objects-optimization.dc.html): the .glb an artist or a
 * gallerist uploads for an Object. It is kept in the private bucket, never shown in the room or on
 * a page, until the admin optimizes it on their own machine and uploads the result as the Object's
 * model (the O4 model route). Only the admin downloads it.
 *
 * Pure and client-safe.
 */

/** A raw scan's ceiling: sculptures scanned at full detail run to a few hundred MB. */
export const RAW_SCAN_MAX_BYTES = 500 * 1024 * 1024

/** What a raw scan's row shows; the key itself never leaves the server. */
export type RawScanInfo = {
  fileName: string
  sizeBytes: number
  triangles: number | null
  uploadedAt: string
  uploadedByName: string
}

type ModelFields = {
  modelStatus: string
  modelUrl: string | null
  modelReadyAt: Date | string | null
  rawModelUploadedAt: Date | string | null
}

/** The Object's model is in the room: only an optimized model ever is. */
export const hasRoomModel = (a: Pick<ModelFields, 'modelStatus' | 'modelUrl'>) =>
  a.modelStatus === 'ready' && !!a.modelUrl

/**
 * "Needs optimization": a raw scan and no optimized model newer than it. An Object whose model is
 * in the room stays placeable meanwhile (that model is what the room shows).
 */
export function needsOptimization(a: ModelFields): boolean {
  if (!a.rawModelUploadedAt) return false
  if (!hasRoomModel(a) || !a.modelReadyAt) return true
  return new Date(a.modelReadyAt).getTime() < new Date(a.rawModelUploadedAt).getTime()
}

/** The file name as stored and shown: the base name, plain characters, at most 120. */
export function rawScanFileName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const base = name.split(/[\\/]/).pop() ?? ''
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim()
  if (!clean.toLowerCase().endsWith('.glb')) return null
  return clean.length > 120 ? `${clean.slice(0, 116)}.glb` : clean
}

export const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

/** "2.1 million triangles", "84,000 triangles". */
export function trianglesText(triangles: number | null): string | null {
  if (triangles === null) return null
  if (triangles >= 1_000_000) return `${(triangles / 1_000_000).toFixed(1)} million triangles`
  return `${triangles.toLocaleString('en-US')} triangles`
}

/** "25 Nov" (this year) or "25 Nov 2025". */
export function shortDate(iso: string | Date, now = new Date()): string {
  const date = new Date(iso)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  }).format(date)
}

/** "148.3 MB · 2.1 million triangles · uploaded by Maria López, 25 Nov". */
export const rawScanLine = (scan: RawScanInfo) =>
  [
    megabytes(scan.sizeBytes),
    trianglesText(scan.triangles),
    `uploaded by ${scan.uploadedByName}, ${shortDate(scan.uploadedAt)}`,
  ]
    .filter(Boolean)
    .join(' · ')

/** Said wherever a raw scan can't go in the room yet. */
export const NEEDS_OPTIMIZATION_HINT = 'The Art Room optimizes this scan before it can be placed.'
