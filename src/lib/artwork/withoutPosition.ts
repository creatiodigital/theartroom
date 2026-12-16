import { crc32, inflateSync } from 'node:zlib'

/**
 * A print original (JPEG, PNG or TIFF) without the position it was taken at, and with every other
 * byte as it was: it goes to the print lab, so its picture is never saved again and its color
 * profile and resolution stay (owner, 2026-12-14). The file keeps its length. For a photo shown on
 * the site, see `withoutLocation`.
 *
 * `null` when it has no position. Throws when it may have one that can't be taken out this way.
 */
export function withoutPosition(file: Buffer): Buffer | null {
  const clean = Buffer.from(file)
  const chunks = clean.readUInt32BE(0) === PNG ? pngChunks(clean) : []

  let found = blankXmp(clean)
  for (const notes of cameraNotes(clean, chunks)) found = blankGps(notes) || found

  const texts = [
    clean,
    ...chunks.flatMap(({ start, end, type }) => unpacked(type, clean.subarray(start, end))),
  ]
  if (texts.some((text) => OUT_OF_REACH.some((mark) => text.includes(mark, 0, 'latin1')))) {
    throw new Error('It may have a place in notes that can’t be cleaned')
  }
  if (!found) return null
  // A PNG signs each of its parts.
  for (const { type, start, end } of chunks) {
    if (type !== 'IDAT') clean.writeUInt32BE(crc32(clean.subarray(start - 4, end)), end)
  }
  return clean
}

const PNG = 0x89504e47

/**
 * Notes kept in pieces (long XMP), inside Photoshop's own or written out as a text; and, once the
 * rest is blanked, a position nothing above has found.
 */
const OUT_OF_REACH = [
  'http://ns.adobe.com/xmp/extension/',
  '8BIM\x04\x22',
  'Raw profile type',
  'GPSLatitude',
  'GPSLongitude',
]

type Chunk = { type: string; start: number; end: number }

function pngChunks(file: Buffer): Chunk[] {
  const chunks: Chunk[] = []
  for (let at = 8; at + 12 <= file.length; ) {
    const start = at + 8
    const end = start + file.readUInt32BE(at)
    if (end + 4 > file.length) break
    chunks.push({ type: file.toString('latin1', at + 4, start), start, end })
    at = end + 4
  }
  return chunks
}

/** A PNG's text, when it is stored compressed: after its name, and for `iTXt` its language too. */
function unpacked(type: string, text: Buffer): Buffer[] {
  const name = text.indexOf(0)
  if (type === 'zTXt') return [inflateSync(text.subarray(name + 2))]
  if (type !== 'iTXt' || text[name + 1] !== 1) return []
  const language = text.indexOf(0, name + 3)
  return [inflateSync(text.subarray(text.indexOf(0, language + 1) + 1))]
}

/** Each place the camera's own notes are in, as its part of the file: they are laid out as a TIFF. */
function cameraNotes(file: Buffer, chunks: Chunk[]): Buffer[] {
  const order = file.toString('latin1', 0, 2)
  if (order === 'II' || order === 'MM') return [file]
  const parts = chunks
    .filter(({ type }) => type === 'eXIf')
    .map(({ start, end }) => file.subarray(start, end))
  if (chunks.length) return parts

  // A JPEG: FF E1, the length, "Exif". Also in the pictures a phone adds behind the first one.
  for (let at = file.indexOf('Exif\0\0'); at !== -1; at = file.indexOf('Exif\0\0', at + 1)) {
    if (at < 4 || file.readUInt16BE(at - 4) !== 0xffe1) continue
    parts.push(file.subarray(at + 6, at - 2 + file.readUInt16BE(at - 2)))
  }
  return parts
}

const GPS_POINTER = 0x8825
/** Bytes per value, by the TIFF's type number. */
const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]
const ENTRY = 12

/** Leaves the notes' GPS part with its version only, as editors write it for a photo with no place. */
function blankGps(notes: Buffer): boolean {
  const little = notes.toString('latin1', 0, 2) === 'II'
  const u16 = (at: number) => (little ? notes.readUInt16LE(at) : notes.readUInt16BE(at))
  const u32 = (at: number) => (little ? notes.readUInt32LE(at) : notes.readUInt32BE(at))
  if (u16(2) !== 42) throw new Error('Not notes we can read: it may have a place')

  let found = false
  const seen = new Set<number>()
  for (let list = u32(4); list && !seen.has(list); list = u32(list + 2 + u16(list) * ENTRY)) {
    seen.add(list)
    for (let i = 0; i < u16(list); i++) {
      const entry = list + 2 + i * ENTRY
      if (u16(entry) === GPS_POINTER && blank(u32(entry + 8))) found = true
    }
  }
  return found

  function blank(gps: number): boolean {
    const entries = Array.from({ length: u16(gps) }, (_, i) => gps + 2 + i * ENTRY)
    if (entries.every((entry) => u16(entry) === 0)) return false
    for (const entry of entries) {
      const bytes = (TYPE_BYTES[u16(entry + 2)] ?? 0) * u32(entry + 4)
      // Up to 4 bytes are in the entry itself.
      if (bytes > 4) notes.fill(0, u32(entry + 8), u32(entry + 8) + bytes)
    }
    notes.fill(0, gps, gps + 2 + entries.length * ENTRY + 4)
    // One entry: tag 0, the version, of 4 single bytes.
    const write = (value: number, at: number, size: number) =>
      little ? notes.writeUIntLE(value, at, size) : notes.writeUIntBE(value, at, size)
    write(1, gps, 2)
    write(1, gps + 4, 2)
    write(4, gps + 6, 4)
    notes.set([2, 3, 0, 0], gps + 10)
    return true
  }
}

const XMP_END = '</rdf:RDF>'
const GPS_NAME = '[\\w-]+:GPS(?!VersionID)\\w*'
const XMP_GPS = new RegExp(
  `<(${GPS_NAME})\\b[^>]*>[\\s\\S]*?</\\1>|${GPS_NAME}\\s*=\\s*(?:"[^"]*"|'[^']*')`,
  'gi',
)

/** The editors' notes are text: each property of the position becomes as many spaces. */
function blankXmp(file: Buffer): boolean {
  let found = false
  for (let at = file.indexOf('<rdf:RDF'); at !== -1; at = file.indexOf('<rdf:RDF', at + 1)) {
    const end = file.indexOf(XMP_END, at)
    if (end === -1) break
    const text = file.toString('latin1', at, end)
    const blanked = text.replace(XMP_GPS, (property) => ' '.repeat(property.length))
    if (blanked === text) continue
    file.write(blanked, at, 'latin1')
    found = true
  }
  return found
}
