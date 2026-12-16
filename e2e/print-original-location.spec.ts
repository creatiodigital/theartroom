import { crc32, deflateSync } from 'node:zlib'

import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import { withoutPosition } from '@/lib/artwork/withoutPosition'

/**
 * A print original can say where the photo was taken (docs/unique-sales, "Photos and videos lose
 * their location"). Only that comes out: the file that goes to the print lab keeps its picture,
 * color profile, resolution and size to the byte.
 */

/** 41°23'17"N 2°10'11"E, as a camera writes it: pairs of numbers, in the file's byte order. */
const SECONDS = [4117, 100]
const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" dc:format="kept" exif:GPSLatitude="41,23.28N"><exif:GPSLongitude>2,10.19E</exif:GPSLongitude></rdf:Description></rdf:RDF></x:xmpmeta>`

const picture = (xmp = XMP) =>
  sharp({
    create: {
      width: 64,
      height: 48,
      channels: 3,
      background: '#8a5a2b',
      noise: { type: 'gaussian', mean: 120, sigma: 40 },
    },
  })
    .withIccProfile('p3')
    .withXmp(xmp)
    .withMetadata({ density: 300 })

const GPS = {
  GPSLatitudeRef: 'N',
  GPSLatitude: `41/1 23/1 ${SECONDS.join('/')}`,
  GPSLongitudeRef: 'E',
  GPSLongitude: '2/1 10/1 11/1',
}
const fromPhone = (xmp?: string) =>
  picture(xmp).withExifMerge({ IFD0: { Make: 'E2E Phone' }, IFD3: GPS })

const text = (value: string) => Buffer.from(value, 'latin1')
/** A part of a PNG: its length, its type, its content, its signature. */
const part = (type: string, content: Buffer) => {
  const body = Buffer.concat([text(type), content])
  const ends = Buffer.alloc(8)
  ends.writeUInt32BE(content.length, 0)
  ends.writeUInt32BE(crc32(body), 4)
  return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)])
}
const png = (type: string, content: Buffer) =>
  Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part(type, content)])

/** Every part still carries its right signature: some readers refuse a PNG without. */
const isSigned = (file: Buffer) => {
  for (let at = 8; at < file.length; ) {
    const end = at + 8 + file.readUInt32BE(at)
    if (file.readUInt32BE(end) !== crc32(file.subarray(at + 4, end))) return false
    at = end + 4
  }
  return true
}

/** A PNG as a phone's is: its notes as plain text, where sharp packs them. */
async function pngWithPlace(): Promise<Buffer> {
  const file = await fromPhone().png().toBuffer()
  const at = file.indexOf('zTXtXML:com.adobe.xmp') - 4
  return Buffer.concat([
    file.subarray(0, at),
    part('iTXt', text(`XML:com.adobe.xmp\0\0\0\0\0${XMP}`)),
    file.subarray(at + 12 + file.readUInt32BE(at)),
  ])
}

/** A TIFF with its place: sharp writes none, so its directory is written again with one more entry. */
async function tiffWithPlace(): Promise<Buffer> {
  const file = await picture().tiff({ compression: 'lzw' }).toBuffer()
  expect(file.toString('latin1', 0, 2)).toBe('II')
  const first = file.readUInt32LE(4)
  const count = file.readUInt16LE(first)
  const entries = Array.from({ length: count }, (_, i) =>
    file.subarray(first + 2 + i * 12, first + 14 + i * 12),
  )
  const gpsAt = file.length
  const gps = Buffer.alloc(2 + 2 * 12 + 4 + 24)
  gps.writeUInt16LE(2, 0)
  gps.writeUInt16LE(1, 2)
  gps.writeUInt16LE(2, 4)
  gps.writeUInt32LE(2, 6)
  gps.write('N', 10)
  gps.writeUInt16LE(2, 14)
  gps.writeUInt16LE(5, 16)
  gps.writeUInt32LE(3, 18)
  gps.writeUInt32LE(gpsAt + 30, 22)
  ;[41, 1, 23, 1, ...SECONDS].forEach((n, i) => gps.writeUInt32LE(n, 30 + i * 4))

  const pointer = Buffer.alloc(12)
  pointer.writeUInt16LE(0x8825, 0)
  pointer.writeUInt16LE(4, 2)
  pointer.writeUInt32LE(1, 4)
  pointer.writeUInt32LE(gpsAt, 8)
  const sorted = [...entries, pointer].sort((a, b) => a.readUInt16LE(0) - b.readUInt16LE(0))
  const head = Buffer.alloc(2)
  head.writeUInt16LE(count + 1)
  const whole = Buffer.concat([file, gps, head, ...sorted, Buffer.alloc(4)])
  whole.writeUInt32LE(gpsAt + gps.length, 4)
  return whole
}

const seconds = (order: 'LE' | 'BE') => {
  const bytes = Buffer.alloc(8)
  SECONDS.forEach((n, i) =>
    order === 'LE' ? bytes.writeUInt32LE(n, i * 4) : bytes.writeUInt32BE(n, i * 4),
  )
  return bytes
}
const saysWhere = (file: Buffer) =>
  file.includes(seconds('LE')) ||
  file.includes(seconds('BE')) ||
  file.includes('41,23.28N') ||
  file.includes('2,10.19E')

const looks = async (file: Buffer) => {
  const { data } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const { icc, density, width, height, depth, space } = await sharp(file).metadata()
  return {
    pixels: data.toString('base64'),
    icc: icc?.toString('base64'),
    density,
    width,
    height,
    depth,
    space,
  }
}

for (const [format, make] of [
  ['JPEG', () => fromPhone().jpeg({ quality: 95 }).toBuffer()],
  ['PNG', pngWithPlace],
  ['TIFF', tiffWithPlace],
] as const) {
  test(`a ${format} loses its place and nothing else`, async () => {
    const original = await make()
    expect(saysWhere(original)).toBe(true)
    const before = await looks(original)
    expect(before.icc).toBeTruthy()
    expect(before.density).toBe(300)

    const clean = withoutPosition(original) as Buffer
    expect(saysWhere(clean)).toBe(false)
    expect(clean.length).toBe(original.length)
    expect(await looks(clean)).toEqual(before)
    // What isn't a place stays: what it was taken with, and the other notes.
    expect(clean.includes('dc:format="kept"')).toBe(true)
    if (format !== 'TIFF') expect(clean.includes('E2E Phone')).toBe(true)
    if (format === 'PNG') expect(isSigned(clean)).toBe(true)
    // Done once, there is nothing left to do; the file given isn't touched.
    expect(withoutPosition(clean)).toBeNull()
    expect(saysWhere(original)).toBe(true)
  })
}

test('a second picture behind the first one, as phones store it, loses its place too', async () => {
  const one = await fromPhone().jpeg().toBuffer()
  const clean = withoutPosition(Buffer.concat([one, one])) as Buffer
  expect(saysWhere(clean)).toBe(false)
  expect(clean.length).toBe(one.length * 2)
})

test('a file that says no place is left alone', async () => {
  const none = XMP.replace(/ exif:GPSLatitude="[^"]*"/, '').replace(/<exif:GPSL.*GPSLongitude>/, '')
  for (const file of [
    await picture(none).jpeg().toBuffer(),
    await picture(none).png().toBuffer(),
    await picture(none).tiff().toBuffer(),
    // Only the version of the notation, which editors write by themselves.
    await picture(none.replace('dc:format', 'exif:GPSVersionID="2.2.0.0" dc:format'))
      .withExifMerge({ IFD3: { GPSVersionID: '2 2 0 0' } })
      .jpeg()
      .toBuffer(),
  ]) {
    expect(withoutPosition(file)).toBeNull()
  }
})

test('a file whose place can’t be taken out is refused, never passed as clean', async () => {
  const file = await picture().jpeg().toBuffer()
  const after = (notes: string) => Buffer.concat([file, text(notes)])
  for (const hidden of [
    // Split in pieces, as very long notes are, or cut short.
    after('http://ns.adobe.com/xmp/extension/ 41,23.28N'),
    after('exif:GPSLatitude="41,23.28N"'),
    // Packed, in either of a PNG's two ways.
    await fromPhone().png().toBuffer(),
    png('iTXt', Buffer.concat([text('XML:com.adobe.xmp\0\x01\0en\0XMP\0'), deflateSync(XMP)])),
  ]) {
    expect(() => withoutPosition(hidden)).toThrow(/place/)
  }
})
