/**
 * Exhibition sound (docs/background-sound): one sound file for a whole exhibition (music, a voice,
 * ambient sound), heard everywhere in the 3D room at the same volume. Not a sound work: those hang
 * on a wall and belong to the library.
 *
 * Kept in `Exhibition.exhibitionSound`, set in the 3D editor; visitors get the published
 * snapshot's, without the file's details or who confirmed the rights (`roomSoundOf`).
 *
 * Pure and client-safe.
 */

/** A file's ceiling (owner, 2026-12-11): about 28 minutes of music, or 55 of a voice. */
export const EXHIBITION_SOUND_MAX_BYTES = 40 * 1024 * 1024

export const SOUND_CREDIT_MAX = 120
export const SOUND_TRANSCRIPT_MAX = 20_000
export const SOUND_FADE_IN_MAX = 10
/** "Quieter during works": a quarter of its volume while a work's sound or video plays. */
export const SOUND_DUCKED_SHARE = 0.25

/** What the panel's Save sends. */
export type SoundSettings = {
  /** 0–1. */
  volume: number
  loop: boolean
  /** Seconds, 0–10. */
  fadeInSec: number
  duckDuringWorks: boolean
  credit: string | null
  transcript: string | null
}

/** What a visitor's room gets. */
export type RoomSound = SoundSettings & {
  url: string
  /** Read from the file, for display only; null when the file doesn't say. */
  durationSec: number | null
}

/** The whole record, as the column keeps it and the editor reads it. */
export type ExhibitionSound = RoomSound & {
  fileName: string
  bytes: number
  /** The account that ticked "I own this sound or have permission…", and when (ISO). */
  rightsConfirmedBy: string
  rightsConfirmedAt: string
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  volume: 0.4,
  loop: true,
  fadeInSec: 3,
  duckDuringWorks: true,
  credit: null,
  transcript: null,
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

const numberIn = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** Settings as sent or stored, each within its range; anything missing or wrong takes its default. */
export function soundSettingsOf(value: unknown): SoundSettings {
  const v = record(value) ?? {}
  return {
    volume: numberIn(v.volume, 0, 1, DEFAULT_SOUND_SETTINGS.volume),
    loop: flag(v.loop, DEFAULT_SOUND_SETTINGS.loop),
    fadeInSec: numberIn(v.fadeInSec, 0, SOUND_FADE_IN_MAX, DEFAULT_SOUND_SETTINGS.fadeInSec),
    duckDuringWorks: flag(v.duckDuringWorks, DEFAULT_SOUND_SETTINGS.duckDuringWorks),
    // The credit is one line.
    credit: textOf(v.credit)?.replace(/\s+/g, ' ') ?? null,
    transcript: textOf(v.transcript),
  }
}

/** Too long to keep, as sent: refused, never cut. */
export const soundTextTooLong = (settings: SoundSettings): boolean =>
  (settings.credit?.length ?? 0) > SOUND_CREDIT_MAX ||
  (settings.transcript?.length ?? 0) > SOUND_TRANSCRIPT_MAX

/** A visitor's copy, or null when there is no sound: never who confirmed the rights. */
export function roomSoundOf(value: unknown): RoomSound | null {
  const v = record(value)
  const url = textOf(v?.url)
  if (!v || !url) return null
  return {
    url,
    durationSec: typeof v.durationSec === 'number' && v.durationSec > 0 ? v.durationSec : null,
    ...soundSettingsOf(v),
  }
}

/** The stored record, or null: what isn't one is no sound. */
export function exhibitionSoundOf(value: unknown): ExhibitionSound | null {
  const room = roomSoundOf(value)
  const v = record(value)
  if (!room || !v) return null
  return {
    ...room,
    fileName: textOf(v.fileName) ?? 'sound',
    bytes: numberIn(v.bytes, 0, Number.MAX_SAFE_INTEGER, 0),
    rightsConfirmedBy: textOf(v.rightsConfirmedBy) ?? '',
    rightsConfirmedAt: textOf(v.rightsConfirmedAt) ?? '',
  }
}

/** The file's name as stored and shown: the base name, plain characters, at most 120. */
export function soundFileName(name: unknown): string {
  if (typeof name !== 'string') return 'sound'
  const base = name.split(/[\\/]/).pop() ?? ''
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim()
  return clean.slice(-120) || 'sound'
}

const MB = 1024 * 1024

/** "6.8 MB", "40 MB". */
export const soundSize = (bytes: number): string =>
  `${Math.max(0.1, Math.round((bytes / MB) * 10) / 10)} MB`

/** "4:12", "1:02:05". */
export function soundTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const rest = String(s % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/** Why a file can't be used, and what to do about it. */
export type SoundRefusal = { error: string; help: string }

/** Rounded up, so a file just over never reads as the limit itself. */
export const soundTooBig = (bytes: number): SoundRefusal => ({
  error: `This file is ${Math.ceil((bytes / MB) * 10) / 10} MB. The limit is ${EXHIBITION_SOUND_MAX_BYTES / MB} MB.`,
  help: 'Export it as MP3 at 192 kbps (or 96 kbps mono for a voice) and try again.',
})

export const SOUND_WRONG_TYPE: SoundRefusal = {
  error: 'This file type can’t be used.',
  help: 'Upload an MP3 or M4A.',
}

export const SOUND_RIGHTS_NEEDED: SoundRefusal = {
  error: 'Confirm you may use this sound first.',
  help: 'Tick the box above, then choose the file.',
}

/** Whose sound it is, always (owner, 2026-12-11: no copyright issues): visitors are shown it. */
export const SOUND_CREDIT_NEEDED: SoundRefusal = {
  error: 'Add a credit: whose sound it is.',
  help: 'Visitors see it with the sound.',
}

export const SOUND_RIGHTS_TEXT = 'I own this sound or have permission to use it in this exhibition.'
