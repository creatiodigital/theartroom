import { expect, test, type BrowserContext } from '@playwright/test'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'

import { withoutLocation } from '@/lib/artwork/withoutLocation'
import prisma from '@/lib/prisma'
import { extractR2KeyFromUrl, getPublicBucketObjectBuffer, getR2ObjectSize } from '@/lib/r2'

import {
  setupGalleristFixture,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInWithCredentials } from './plain-admin-helpers'
import { approvedPiece } from './unique-sale-helpers'

/**
 * A photo from a phone says where it was taken: the artist's studio, so their private pickup address
 * (docs/unique-sales UQ3). Nothing an artist adds to an original's page keeps it.
 */

/** 41°23'N 2°10'E, as a phone writes it, on a photo held upright. */
const phonePhoto = (format: 'jpeg' | 'png' | 'webp' = 'jpeg') =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: '#336699' } })
    .withExif({
      IFD0: { Make: 'E2E Phone' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '41/1 23/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '2/1 10/1 0/1',
      },
    })
    .withMetadata({ orientation: 6 })
    .toFormat(format)
    .toBuffer()

const box = (type: string, ...content: Buffer[]) => {
  const body = Buffer.concat(content)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}
const text = (value: string) => Buffer.from(value, 'latin1')
const COORDINATES = '+41.3874+002.1686+012.000/'

test('a photo loses where and with what it was taken, and stays upright', async () => {
  for (const format of ['jpeg', 'png', 'webp'] as const) {
    const photo = await phonePhoto(format)
    const before = await sharp(photo).metadata()
    expect(before, format).toMatchObject({ width: 60, height: 40, orientation: 6 })
    expect(before.exif?.length, format).toBeGreaterThan(150)
    const clean = await withoutLocation('image', photo)
    const after = await sharp(clean as Buffer).metadata()
    expect(after, format).toMatchObject({ format, width: 40, height: 60 })
    expect(after.exif, format).toBeUndefined()
    expect(after.xmp, format).toBeUndefined()
  }
})

test('a photo with nothing written in it stays the very same file', async () => {
  const plain = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } })
    .jpeg()
    .toBuffer()
  expect(await withoutLocation('image', plain)).toBeNull()
})

test('a video loses its place, and every byte of its picture stays where it was', async () => {
  const picture = box('mdat', text(`frames ${COORDINATES} frames`))
  const video = Buffer.concat([
    box('ftyp', text('isom')),
    picture,
    box(
      'moov',
      box('mvhd', text('times')),
      box('trak', box('tkhd', text('track')), box('udta', text(COORDINATES))),
      box('udta', box('©xyz', text(`..\x15\xc7${COORDINATES}`)), box('loci', text('here'))),
      box('meta', text(`com.apple.quicktime.location.ISO6709 data ${COORDINATES}`)),
    ),
    box('uuid', text(`<x:xmpmeta exif:GPSLatitude="${COORDINATES}">`)),
  ])
  const clean = (await withoutLocation('video', video)) as Buffer
  expect(clean.length).toBe(video.length)
  const at = clean.indexOf(picture)
  expect(at).toBe(video.indexOf(picture))
  const rest = Buffer.concat([clean.subarray(0, at), clean.subarray(at + picture.length)])
  expect(rest.toString('latin1')).not.toMatch(/41\.3|2\.16|here/)
  expect(rest.toString('latin1')).toMatch(/times.*track/s)

  const nowhere = Buffer.concat([box('ftyp', text('isom')), box('moov', text('no place'))])
  expect(await withoutLocation('video', nowhere)).toBeNull()
})

test.describe('on an original', () => {
  let fx: GalleristFixture
  let artist: BrowserContext

  test.beforeAll(async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
    fx = await setupGalleristFixture()
    await approvedPiece(fx.managedArtworkId)
    const password = `Artist-${fx.tag}-9!`
    const user = await prisma.user.update({
      where: { id: fx.managedId },
      data: { password: await bcrypt.hash(password, 10) },
      select: { email: true },
    })
    artist = await signInWithCredentials(browser, baseURL, {
      email: user.email as string,
      password,
    })
  })
  test.afterAll(async () => {
    await artist?.close()
    await teardownGalleristFixture(fx)
  })

  test('a photo the artist adds is stored without its place, and the first file is gone', async () => {
    const artworkId = fx.managedArtworkId
    const post = async (data: Record<string, unknown>) => {
      const res = await artist.request.post('/api/artwork-media', { data: { artworkId, ...data } })
      expect(res.status(), await res.text()).toBe(200)
      return res.json()
    }
    const photo = await phonePhoto()
    const { presignedUrl, key } = (await post({
      type: 'request-upload',
      contentType: 'image/jpeg',
      fileSize: photo.length,
    })) as { presignedUrl: string; key: string }
    const put = await fetch(presignedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: new Uint8Array(photo),
    })
    expect(put.ok).toBe(true)
    await post({ type: 'complete', key, width: 40, height: 60, role: 'front' })

    const { id, url } = await prisma.artworkMedia.findFirstOrThrow({ where: { artworkId } })
    const stored = extractR2KeyFromUrl(url) as string
    const { exif, width } = await sharp(await getPublicBucketObjectBuffer(stored)).metadata()
    expect(exif).toBeUndefined()
    expect(width).toBe(40)
    expect(stored).not.toBe(key)
    expect(await getR2ObjectSize(key)).toBeNull()

    const gone = await artist.request.delete('/api/artwork-media', { data: { id } })
    expect(gone.status(), await gone.text()).toBe(200)
  })
})
