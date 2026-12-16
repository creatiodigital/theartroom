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
 * (docs/unique-sales UQ3). Nothing an artist adds to an original's page keeps it, nor a video artwork.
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

/** An MP4 as a phone writes it: its picture, and where it was taken. */
const phoneVideo = () =>
  Buffer.concat([
    box('ftyp', text('isom')),
    box('mdat', text('frames')),
    box('moov', box('mvhd', text('times')), box('udta', box('©xyz', text(COORDINATES)))),
  ])

/** A WebM element: its id, its size (`open`: not known, as a browser's recorder writes), its content. */
const element = (id: string, content: Buffer, open = false) => {
  const size = Buffer.alloc(8)
  size.writeBigUInt64BE(BigInt(content.length))
  size[0] = 0x01
  return Buffer.concat([
    Buffer.from(id, 'hex'),
    open ? Buffer.from('01ffffffffffffff', 'hex') : size,
    content,
  ])
}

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

test('a WebM converted from a phone video loses its place too, and nothing in it moves', async () => {
  const tags = element(
    '1254c367',
    element(
      '7373',
      element(
        '67c8',
        Buffer.concat([element('45a3', text('LOCATION')), element('4487', text(COORDINATES))]),
      ),
    ),
  )
  for (const open of [false, true]) {
    const picture = element('1f43b675', element('a3', text(`frames ${COORDINATES}`)), open)
    const video = Buffer.concat([
      element('1a45dfa3', element('4282', text('webm'))),
      element(
        '18538067',
        Buffer.concat([element('1549a966', text('times')), tags, picture, tags]),
        open,
      ),
    ])
    const clean = (await withoutLocation('video', video)) as Buffer
    expect(clean.length).toBe(video.length)
    const at = video.indexOf(picture)
    expect(clean.subarray(at, at + picture.length).equals(picture)).toBe(true)
    expect(
      clean.subarray(0, video.indexOf(tags)).equals(video.subarray(0, video.indexOf(tags))),
    ).toBe(true)
    const rest = Buffer.concat([clean.subarray(0, at), clean.subarray(at + picture.length)])
    expect(rest.toString('latin1')).not.toMatch(/41\.3|LOCATION/)
    // Cleaned already: nothing left to remove.
    expect(await withoutLocation('video', clean)).toBeNull()
  }
})

test.describe('what an artist uploads', () => {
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

  /** The video artwork's file as stored: its picture is whole, its place gone. */
  const expectClean = async (url: string) => {
    const stored = await getPublicBucketObjectBuffer(extractR2KeyFromUrl(url) as string)
    expect(stored.length).toBe(phoneVideo().length)
    expect(stored.includes('frames')).toBe(true)
    expect(stored.includes('41.3874')).toBe(false)
  }
  const videoOf = async (id: string) =>
    (await prisma.artwork.findUniqueOrThrow({ where: { id }, select: { videoUrl: true } })).videoUrl

  test('a video artwork is stored without its place, and the first file is gone', async () => {
    const slug = `e2e-video-${fx.tag}`
    const { id } = await prisma.artwork.create({
      data: { userId: fx.managedId, name: slug, slug, title: 'E2E Video', artworkType: 'video' },
      select: { id: true },
    })
    const file = { name: 'phone.mp4', mimeType: 'video/mp4', buffer: phoneVideo() }

    // From the artwork's editor: straight to the storage, then checked there.
    const page = await artist.newPage()
    const asked = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/upload/video') &&
        res.request().postData()?.includes('request-upload') === true,
    )
    // The storage takes files from the site's own address only; passed along here, any port will do.
    await page.route(/r2\.cloudflarestorage\.com/, async (route) => {
      const response = await route.fetch()
      const headers = { ...response.headers(), 'access-control-allow-origin': '*' }
      await route.fulfill({ response, headers })
    })
    await page.goto(`/dashboard/artworks/${id}/edit`)
    await page.locator('input[type=file][accept^="video"]').setInputFiles(file)
    const { key } = (await (await asked).json()) as { key: string }
    await expect.poll(() => videoOf(id)).not.toBeNull()
    const first = (await videoOf(id)) as string
    await expectClean(first)
    expect(await getR2ObjectSize(key)).toBeNull()
    // The editor plays the stored one, not the one that's gone.
    await expect(page.locator(`video[src="${first}"]`)).toBeAttached()
    await page.close()

    // From the 3D editor, which sends the file through the server.
    const sent = await artist.request.post(`/api/artworks/${id}/video`, {
      multipart: { video: file },
    })
    expect(sent.status(), await sent.text()).toBe(200)
    await expectClean((await videoOf(id)) as string)

    expect((await artist.request.delete(`/api/artworks/${id}/video`)).status()).toBe(200)
  })
})
