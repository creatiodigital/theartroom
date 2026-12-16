import sharp from 'sharp'

/**
 * A photo or video without what the camera wrote in it. A phone writes where it was taken: for an
 * artist that is their studio, so the private pickup address (docs/unique-sales UQ3), and these
 * files are public.
 *
 * `null` when there was nothing to remove: the file stays as it was. Throws when the photo can't
 * be read, so the caller refuses it instead of publishing it.
 */
export async function withoutLocation(
  kind: 'image' | 'video',
  file: Buffer,
): Promise<Buffer | null> {
  return kind === 'image' ? cleanPhoto(file) : cleanVideo(file)
}

/** Encoded again, so a second picture tucked behind the first one (and its own position) goes too. */
async function cleanPhoto(file: Buffer): Promise<Buffer | null> {
  const photo = sharp(file)
  const { format, exif, xmp, iptc, comments } = await photo.metadata()
  if (!exif && !xmp && !iptc && !comments?.length) return null

  // Turned upright first: which way up it goes is also written in what we remove. The color
  // profile stays, or the colors would change.
  const upright = photo.autoOrient().keepIccProfile()
  if (format === 'png') return upright.png().toBuffer()
  if (format === 'webp') return upright.webp({ quality: 92 }).toBuffer()
  return upright.jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()
}

/** Where an MP4 keeps what was written about it; the player needs none of it. */
const NOTES = new Set(['udta', 'meta', 'uuid'])
const HOLDS_NOTES = new Set(['moov', 'trak'])
const HEADER = 8

/** A WebM's parts, by their ids: its tags are the notes. */
const EBML = 0x1a45dfa3
const SEGMENT = 0x18538067
const CLUSTER = 0x1f43b675
const TAGS = 0x1254c367
const VOID = 0xec

/**
 * The notes are blanked where they are, as free space: a video finds its frames by their place in
 * the file, so nothing may move.
 */
function cleanVideo(file: Buffer): Buffer | null {
  const clean = Buffer.from(file)
  const isWebm = file.readUInt32BE(0) === EBML
  const found = isWebm ? blankTags(clean) : blankNotes(clean, 0, clean.length)
  return found ? clean : null
}

function blankNotes(file: Buffer, from: number, to: number): boolean {
  let found = false
  let at = from
  while (at + HEADER <= to) {
    const type = file.toString('latin1', at + 4, at + HEADER)
    const short = file.readUInt32BE(at)
    // 1: the real size follows in 8 bytes. 0: up to the end.
    const long = short === 1 && at + 16 <= to
    const size = long ? Number(file.readBigUInt64BE(at + HEADER)) : short === 0 ? to - at : short
    const start = at + (long ? 16 : HEADER)
    const end = at + size
    if (end < start || end > to) return found

    if (NOTES.has(type)) {
      file.write('free', at + 4, 'latin1')
      file.fill(0, start, end)
      found = true
    } else if (HOLDS_NOTES.has(type) && blankNotes(file, start, end)) {
      found = true
    }
    at = end
  }
  return found
}

function blankTags(file: Buffer): boolean {
  let found = false
  let at = 0
  while (at < file.length) {
    const idBytes = Math.clz32(file[at]) - 23
    const sizeAt = at + idBytes
    if (idBytes > 4 || sizeAt >= file.length) return found
    const sizeBytes = Math.clz32(file[sizeAt]) - 23
    const start = sizeAt + sizeBytes
    if (sizeBytes > 8 || start > file.length) return found
    const id = file.readUIntBE(at, idBytes)

    // The size without its first 1, which says how many bytes it takes. All ones: not known.
    let size = BigInt(`0x${file.toString('hex', sizeAt, start)}`) - (1n << BigInt(7 * sizeBytes))
    const open = size === (1n << BigInt(7 * sizeBytes)) - 1n
    // Everything is inside the segment, and an open cluster ends where the next part starts.
    if (id === SEGMENT || (id === CLUSTER && open)) size = 0n
    else if (open) return found
    const end = start + Number(size)
    if (end > file.length) return found

    if (id === TAGS) {
      // Free space of the same length: its id, the length in 8 bytes, and zeros.
      file.fill(0, at, end)
      file[at] = VOID
      file.writeBigUInt64BE((1n << 56n) + BigInt(end - at - 9), at + 1)
      found = true
    }
    at = end
  }
  return found
}
