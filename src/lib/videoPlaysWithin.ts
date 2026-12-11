/**
 * A video in proximity mode plays while the visitor is within this distance, in meters. The room
 * never uses less than 4 m, and with no value at all it uses 5 m. The editor's Plays within field
 * shows this same number, so the field and the room never disagree (docs/artist-guide Q-G15).
 */
export const PLAYS_WITHIN_MIN_M = 4
export const PLAYS_WITHIN_FALLBACK_M = 5

export const playsWithinMeters = (saved: number | null | undefined): number =>
  Math.max(PLAYS_WITHIN_MIN_M, saved ?? PLAYS_WITHIN_FALLBACK_M)
