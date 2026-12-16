/**
 * The gallerist's cut (docs/gallerist-cut): a percentage of the gallery commission on the prints
 * of an artist they manage. Pure and client-safe: the panel's money example, the confirm dialog and
 * the server's stored amounts all come from here, so they never disagree.
 *
 * Never a rate in here: the commission rates come from SiteSettings (Sales › Pricing), the cut %
 * from the artist (`User.galleristCutPct`), a sold line's amounts from what it stored at payment.
 */

/** What a sold line stores about the cut when the buyer pays (PrintOrderItem / PrintOrder). */
export type CutStamp = {
  galleristUserId: string | null
  galleristCutPct: number | null
  galleristCents: number | null
}

export const NO_CUT: CutStamp = {
  galleristUserId: null,
  galleristCutPct: null,
  galleristCents: null,
}

/**
 * Which cut (GalleristCutChange.kind; docs/unique-sales UQ2): an artist's gallerist has one on
 * prints and one on originals, set apart (owner, 2026-12-13).
 */
export type CutKind = 'prints' | 'originals'

export const isCutKind = (value: unknown): value is CutKind =>
  value === 'prints' || value === 'originals'

/** What a cut field says when `parseCutPct` refuses it (admin-cut-states §3), on Save, never live. */
export const INVALID_CUT = 'Enter a percentage from 0 to 100.'

/**
 * A cut the admin typed: 0 to 100, at most one decimal ("20", "12.5", "12,5"). null when it isn't
 * one. The value comes back with exactly one decimal of precision.
 */
export function parseCutPct(input: unknown): number | null {
  const text =
    typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim() : ''
  if (!/^\d{1,3}([.,]\d)?$/.test(text)) return null
  const pct = Number(text.replace(',', '.'))
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null
  return Math.round(pct * 10) / 10
}

/**
 * The cut on a line: its gallery commission × the %, rounded half up to the cent (Q-GC3, approved
 * 2026-12-04). Worked in tenths of a percent, so no floating-point rounding can move a cent.
 * Negative commissions don't exist; a negative input is treated symmetrically all the same.
 */
export function galleristCutCents(galleryCents: number, pct: number): number {
  const tenths = Math.round(pct * 10)
  const sign = galleryCents < 0 ? -1 : 1
  return sign * Math.floor((Math.abs(galleryCents) * tenths + 500) / 1000)
}

/** What the gallery keeps: the commission minus the cut, so the two always add up (Q-GC3). */
export const youKeepCents = (galleryCents: number, cutCents: number) => galleryCents - cutCents

/** "20%", "12.5%", "0%". */
export function formatCutPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`
}

/** The artist as `cutFor` reads them, at the moment the buyer pays. */
export type ArtistForCut = {
  id: string
  galleristCutPct: number | null
  managedBy: { id: string; galleristStatus: string | null; galleristCutEnabled: boolean } | null
}

/**
 * The cut a line gets when the buyer pays (decisions 2, 9, 11; rules 2 and "no cut"): the
 * gallerist managing the artist now, at the artist's cut now. No cut when the artist is managed by
 * The Art Room, by someone who isn't a gallerist (any more), by themselves (a gallerist's own
 * artworks are artist sales), by a gallerist whose cut is off (./cutSwitch), or when no cut is set
 * yet. 0 % set on purpose stores 0.
 */
export function cutFor(artist: ArtistForCut | null | undefined, galleryCents: number): CutStamp {
  const manager = artist?.managedBy
  if (!artist || !manager) return NO_CUT
  if (manager.id === artist.id) return NO_CUT
  if (manager.galleristStatus !== 'active' && manager.galleristStatus !== 'invited') return NO_CUT
  if (!manager.galleristCutEnabled) return NO_CUT
  const pct = artist.galleristCutPct
  if (pct === null || !Number.isFinite(pct) || pct < 0 || pct > 100) return NO_CUT
  return {
    galleristUserId: manager.id,
    galleristCutPct: pct,
    galleristCents: galleristCutCents(galleryCents, pct),
  }
}
