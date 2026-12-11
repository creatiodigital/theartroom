/**
 * What an uploaded sound really is (docs/background-sound BS1): its type and length, read from its
 * bytes, never from its name or the type the browser gave. MP3 and M4A (AAC) only: they play in
 * every browser, Safari included. Pure: the browser sniffs a file's first bytes before uploading,
 * the server reads the whole file back.
 */

export type SoundFormat = 'mp3' | 'm4a'

export const SOUND_CONTENT_TYPE: Record<SoundFormat, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length))

const uint32 = (bytes: Uint8Array, at: number) =>
  ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0

/** The type by a file's first bytes: a quick word before uploading, or null. */
export function sniffSound(head: Uint8Array): SoundFormat | null {
  if (head.length < 12) return null
  if (ascii(head, 0, 3) === 'ID3' || mp3Frame(head, 0)) return 'mp3'
  if (ascii(head, 4, 4) === 'ftyp') return 'm4a'
  return null
}

/** A whole file: its type and length, or null when it is neither an MP3 nor an M4A. */
export function readSoundFile(
  bytes: Uint8Array,
): { format: SoundFormat; durationSec: number | null } | null {
  const format = sniffSound(bytes)
  const read = format === 'm4a' ? readM4a(bytes) : format === 'mp3' ? readMp3(bytes) : null
  return format && read ? { format, durationSec: read.durationSec } : null
}

/* ----------------------------------------- MP3 ----------------------------------------- */

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const SAMPLE_RATES = [44_100, 48_000, 32_000]

/** A Layer III frame's header at `at`: its length in bytes and its seconds, or null. */
function mp3Frame(bytes: Uint8Array, at: number): { length: number; seconds: number } | null {
  if (at + 4 > bytes.length) return null
  if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return null
  const version = (bytes[at + 1] >> 3) & 3 // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const layer = (bytes[at + 1] >> 1) & 3 // 1: Layer III (0 is AAC's own framing)
  const bitrateIndex = bytes[at + 2] >> 4
  const rateIndex = (bytes[at + 2] >> 2) & 3
  if (version === 1 || layer !== 1) return null
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null
  const mpeg1 = version === 3
  const bitrate = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex] * 1000
  const sampleRate = SAMPLE_RATES[rateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4)
  const samples = mpeg1 ? 1152 : 576
  const padding = (bytes[at + 2] >> 1) & 1
  return {
    length: Math.floor((samples / 8) * (bitrate / sampleRate)) + padding,
    seconds: samples / sampleRate,
  }
}

/** How far past a tag or a damaged stretch the next frame is looked for. */
const RESYNC_BYTES = 64 * 1024

/** The next place from `from` where a frame starts and another follows it; -1 if none is near. */
function nextMp3Frame(bytes: Uint8Array, from: number): number {
  const limit = Math.min(bytes.length - 4, from + RESYNC_BYTES)
  for (let at = from; at <= limit; at++) {
    const frame = mp3Frame(bytes, at)
    if (frame && mp3Frame(bytes, at + frame.length)) return at
  }
  return -1
}

/** Every frame added up, so a variable bitrate reads right without trusting its own header. */
function readMp3(bytes: Uint8Array): { durationSec: number } | null {
  let at = 0
  // The tags in front of the sound: a size in four 7-bit bytes, plus ten for the header.
  while (at + 10 <= bytes.length && ascii(bytes, at, 3) === 'ID3') {
    const size =
      ((bytes[at + 6] & 0x7f) << 21) |
      ((bytes[at + 7] & 0x7f) << 14) |
      ((bytes[at + 8] & 0x7f) << 7) |
      (bytes[at + 9] & 0x7f)
    at += 10 + size + (bytes[at + 5] & 0x10 ? 10 : 0)
  }
  at = nextMp3Frame(bytes, at)
  if (at < 0) return null
  let seconds = 0
  while (at >= 0 && at < bytes.length) {
    const frame = mp3Frame(bytes, at)
    if (frame) {
      seconds += frame.seconds
      at += frame.length
    } else {
      at = nextMp3Frame(bytes, at + 1)
    }
  }
  return { durationSec: seconds }
}

/* ----------------------------------------- M4A ----------------------------------------- */

type Box = { type: string; start: number; end: number }

/** The boxes between two points of the file; a size that runs past the end stops the reading. */
function boxesIn(bytes: Uint8Array, from: number, to: number): Box[] {
  const boxes: Box[] = []
  let at = from
  while (at + 8 <= to) {
    let size = uint32(bytes, at)
    let header = 8
    if (size === 1 && at + 16 <= to) {
      size = uint32(bytes, at + 8) * 2 ** 32 + uint32(bytes, at + 12)
      header = 16
    } else if (size === 0) {
      size = to - at
    }
    if (size < header || at + size > to) break
    boxes.push({ type: ascii(bytes, at + 4, 4), start: at + header, end: at + size })
    at += size
  }
  return boxes
}

const childOf = (bytes: Uint8Array, box: Box | undefined, type: string) =>
  box && boxesIn(bytes, box.start, box.end).find((b) => b.type === type)

/**
 * An MP4 file with a sound track in AAC and no picture track (a video is not a sound). Its length
 * is the movie header's; null when a streamed file leaves it out.
 */
function readM4a(bytes: Uint8Array): { durationSec: number | null } | null {
  if (bytes.length < 12 || ascii(bytes, 4, 4) !== 'ftyp') return null
  const moov = boxesIn(bytes, 0, bytes.length).find((b) => b.type === 'moov')
  if (!moov) return null
  const children = boxesIn(bytes, moov.start, moov.end)

  let sound = false
  for (const trak of children.filter((b) => b.type === 'trak')) {
    const mdia = childOf(bytes, trak, 'mdia')
    const hdlr = childOf(bytes, mdia, 'hdlr')
    if (!hdlr || hdlr.start + 12 > hdlr.end) continue
    const kind = ascii(bytes, hdlr.start + 8, 4)
    if (kind === 'vide') return null
    if (kind !== 'soun') continue
    const stsd = childOf(bytes, childOf(bytes, childOf(bytes, mdia, 'minf'), 'stbl'), 'stsd')
    // Version, flags and the entry count come first; the entry's type names the codec.
    if (stsd && stsd.start + 16 <= stsd.end && ascii(bytes, stsd.start + 12, 4) === 'mp4a') {
      sound = true
    }
  }
  if (!sound) return null

  const mvhd = children.find((b) => b.type === 'mvhd')
  if (!mvhd) return { durationSec: null }
  const long = bytes[mvhd.start] === 1
  const at = mvhd.start + (long ? 20 : 12)
  if (at + (long ? 12 : 8) > mvhd.end) return { durationSec: null }
  const scale = uint32(bytes, at)
  const units = long
    ? uint32(bytes, at + 4) * 2 ** 32 + uint32(bytes, at + 8)
    : uint32(bytes, at + 4)
  const known = scale > 0 && units > 0 && units !== 0xffffffff
  return { durationSec: known ? units / scale : null }
}
