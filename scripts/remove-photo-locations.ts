/**
 * Takes out of the stored photos and videos the place they were taken at (docs/unique-sales/BUILD.md,
 * "Photos and videos lose their location"): new uploads lose it on arrival, these are the ones from
 * before. Four steps, run separately:
 *
 *  1. no flag: ONLY LISTS the files that have a place, by kind and artist. Changes nothing.
 *  2. `--apply`: print originals only. Each one is first copied to the private bucket
 *     (`<env>/location-backups/…`) and the copy read back; then its place is blanked inside the file
 *     (`withoutPosition`: never saved again), its picture, color profile and resolution compared
 *     with the original's, and stored at the same address, so nothing changes in the database.
 *     Anything that differs leaves the file as it was.
 *  3. `--restore`: puts the backups back, whole.
 *  4. `--delete-backups`: once the owner has looked at a few. They say the place: don't keep them.
 *
 * Photos and videos shown on the site are only listed: browsers and the CDN keep a copy of them for a
 * year by address, so they'd need a new one.
 *
 * `--only=<text>` takes only the files with that in their address: an artist, or one artwork's id.
 * `--skip=<text>` leaves out the files with that in their address (one the owner keeps as it is).
 * `--env=production|staging` chooses the files (default: the environment loaded). The public bucket
 * has both; the private one is the loaded environment's own, with its newer print originals.
 *
 *   npx dotenv -e .env.local -- npx tsx scripts/remove-photo-locations.ts [--env=…] [--only=…]
 */
import { createHash } from 'node:crypto'

import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import sharp from 'sharp'

import { withoutLocation } from '@/lib/artwork/withoutLocation'
import { withoutPosition } from '@/lib/artwork/withoutPosition'
import prisma from '@/lib/prisma'
import { R2_ENV_PREFIXES, type R2EnvPrefix } from '@/lib/r2'

const flag = (name: string) => process.argv.includes(`--${name}`)
const option = (name: string) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1]

const env = (option('env') ??
  (process.env.NEXT_PUBLIC_APP_ENV === 'production' ? 'production' : 'staging')) as R2EnvPrefix
if (!R2_ENV_PREFIXES.includes(env)) throw new Error(`--env is one of ${R2_ENV_PREFIXES.join(', ')}`)
const only = option('only') ?? ''
const skip = option('skip')
const wanted = (key: string) => key.includes(only) && !(skip && key.includes(skip))

// ── The storage ──────────────────────────────────────────────────────────────

const PUBLIC = process.env.R2_BUCKET_NAME!
const PRIVATE = process.env.R2_PRIVATE_BUCKET_NAME
// Without one, the app puts private files in the public bucket; the backups say the place.
if (!PRIVATE || PRIVATE === PUBLIC)
  throw new Error('R2_PRIVATE_BUCKET_NAME must be a bucket of its own.')

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
  requestHandler: { connectionTimeout: 5_000, socketTimeout: 60_000 },
})

type Place = { bucket: string; key: string }

async function keysUnder(bucket: string, prefix: string): Promise<string[]> {
  const keys: string[] = []
  let next: string | undefined
  do {
    const page = await r2.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: next }),
    )
    for (const { Key } of page.Contents ?? []) if (Key) keys.push(Key)
    next = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (next)
  return keys
}

async function read({ bucket, key }: Place): Promise<Buffer> {
  // A long download can break off: once more, then it's an error.
  for (let attempt = 1; ; attempt++) {
    try {
      const { Body } = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
      return Buffer.from(await Body!.transformToByteArray())
    } catch (error) {
      if (attempt === 3) throw error
    }
  }
}

const head = ({ bucket, key }: Place) =>
  r2.send(new HeadObjectCommand({ Bucket: bucket, Key: key })).catch(() => null)

const copy = (from: Place, to: Place) =>
  r2.send(
    new CopyObjectCommand({
      Bucket: to.bucket,
      Key: to.key,
      CopySource: `${from.bucket}/${from.key.split('/').map(encodeURIComponent).join('/')}`,
    }),
  )

// ── What has a place ─────────────────────────────────────────────────────────

const PRINT_ORIGINAL = 'print original'
type Found = Place & { kind: string; mb: number; problem?: string }

function kindOf({ bucket, key }: Place): string {
  if (bucket === PRIVATE) return key.includes('/originals/') ? PRINT_ORIGINAL : 'private copy'
  if (key.startsWith('artworks-original/')) return PRINT_ORIGINAL
  if (/\.(mp4|webm|mov)$/i.test(key))
    return key.includes('/supplementary/') ? 'piece video' : 'video artwork'
  return key.includes('/supplementary/') ? 'piece photo' : 'other photo'
}

/** In a video's notes, the place is a text such as +41.3874+002.1686/, or a `loci` box. */
const VIDEO_PLACE = /[+-]\d{2}\.\d{2,}[+-]\d{3}\.\d{2,}|loci/

async function hasPlace(key: string, file: Buffer): Promise<boolean> {
  if (!/\.(mp4|webm|mov)$/i.test(key)) return withoutPosition(file) !== null
  const clean = await withoutLocation('video', file)
  return (
    clean !== null &&
    VIDEO_PLACE.test(file.toString('latin1')) &&
    !VIDEO_PLACE.test(clean.toString('latin1'))
  )
}

async function find(): Promise<{ found: Found[]; read: number }> {
  // .webp is left out: the server makes those from the pixels alone.
  const candidates = (
    await Promise.all([
      ...[`artworks-original/${env}/`, `${env}/`].map(async (prefix) =>
        (await keysUnder(PUBLIC, prefix)).map((key) => ({ bucket: PUBLIC, key })),
      ),
      ...['originals', 'unique-sales', 'packing'].map(async (folder) =>
        (await keysUnder(PRIVATE!, `${env}/${folder}/`)).map((key) => ({ bucket: PRIVATE!, key })),
      ),
    ])
  )
    .flat()
    .filter(({ key }) => /\.(jpe?g|png|tiff?|mp4|webm|mov)$/i.test(key) && wanted(key))

  const found: Found[] = []
  const queue = [...candidates]
  const work = async () => {
    for (let place = queue.shift(); place; place = queue.shift()) {
      const row = { ...place, kind: kindOf(place) }
      try {
        const file = await read(place)
        if (await hasPlace(place.key, file)) found.push({ ...row, mb: file.length / 1e6 })
      } catch (error) {
        found.push({ ...row, mb: 0, problem: (error as Error).message })
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, work))
  return { found: found.sort((a, b) => a.key.localeCompare(b.key)), read: candidates.length }
}

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/

async function list(found: Found[], read: number) {
  const idOf = (key: string) => key.match(UUID)?.[0] ?? ''
  const artworks = await prisma.artwork.findMany({
    where: { id: { in: found.map(({ key }) => idOf(key)).filter(Boolean) } },
    select: { id: true, title: true, user: { select: { name: true, lastName: true } } },
  })
  const about = new Map(
    artworks.map(({ id, title, user }) => [id, { title, artist: `${user.name} ${user.lastName}` }]),
  )
  const groups = new Map<string, Found[]>()
  for (const file of found) {
    const artist = about.get(idOf(file.key))?.artist ?? file.key.split('/').slice(-2)[0]
    const group = `${file.problem ? 'COULD NOT TELL' : file.kind} · ${artist}`
    groups.set(group, [...(groups.get(group) ?? []), file])
  }
  console.log(
    `${env}: ${read} photos and videos read, ${found.filter((f) => !f.problem).length} with a place.`,
  )
  for (const [group, files] of groups) {
    console.log(
      `\n${group}: ${files.length}, ${files.reduce((sum, f) => sum + f.mb, 0).toFixed(0)} MB`,
    )
    for (const { key, problem } of files) {
      console.log(
        `  ${about.get(idOf(key))?.title ?? '(no such artwork here)'}  ${key}${problem ? `  ${problem}` : ''}`,
      )
    }
  }
}

// ── Changing them ────────────────────────────────────────────────────────────

const BACKUPS = `${env}/location-backups/`
const backupOf = ({ bucket, key }: Place): Place => ({
  bucket: PRIVATE!,
  key: `${BACKUPS}${bucket === PRIVATE ? 'private' : 'public'}/${key}`,
})
const backups = async () =>
  (await keysUnder(PRIVATE!, BACKUPS)).filter(wanted).map((key) => {
    const [bucket, ...rest] = key.slice(BACKUPS.length).split('/')
    const file = { bucket: bucket === 'private' ? PRIVATE! : PUBLIC, key: rest.join('/') }
    return { file, backup: { bucket: PRIVATE!, key } }
  })

/** What the print lab gets out of a file, in one line to compare. */
async function printed(file: Buffer): Promise<string> {
  const image = () => sharp(file, { limitInputPixels: false })
  const { width, height, depth, space, density, icc, orientation } = await image().metadata()
  const pixels = createHash('sha256')
  for await (const part of image().raw({ depth })) pixels.update(part as Buffer)
  const profile = icc ? createHash('sha256').update(icc).digest('hex') : 'none'
  return [width, height, depth, space, density, orientation, profile, pixels.digest('hex')].join(
    ' ',
  )
}

async function clean(place: Place): Promise<string> {
  const before = await head(place)
  const original = await read(place)
  const cleaned = withoutPosition(original)
  if (!cleaned || !before) return 'nothing to do'
  if (
    cleaned.length !== original.length ||
    (await printed(cleaned)) !== (await printed(original))
  ) {
    return 'LEFT AS IT WAS: its picture would change'
  }

  // An older backup is the true original: never written over.
  const backup = backupOf(place)
  if (!(await head(backup))) await copy(place, backup)
  if (!(await read(backup)).equals(original))
    return 'LEFT AS IT WAS: its backup isn’t the same file'

  await r2.send(
    new PutObjectCommand({
      Bucket: place.bucket,
      Key: place.key,
      Body: cleaned,
      ContentType: before.ContentType,
      CacheControl: before.CacheControl,
      // Only if nobody has replaced it meanwhile.
      IfMatch: before.ETag,
    }),
  )
  if ((await read(place)).equals(cleaned)) return 'cleaned'
  await copy(backup, place)
  return 'PUT BACK: it wasn’t stored whole'
}

async function main() {
  if (flag('restore')) {
    for (const { file, backup } of await backups()) {
      await copy(backup, file)
      const same = (await read(file)).equals(await read(backup))
      console.log(same ? 'restored' : 'NOT RESTORED', file.key)
    }
  } else if (flag('delete-backups')) {
    for (const { backup } of await backups()) {
      await r2.send(new DeleteObjectCommand({ Bucket: backup.bucket, Key: backup.key }))
      console.log('deleted', backup.key)
    }
  } else {
    const { found, read } = await find()
    await list(found, read)
    if (!flag('apply')) return console.log('\nOnly a list: nothing was changed.')
    console.log()
    for (const { kind, key, bucket, problem } of found) {
      const result =
        problem || kind !== PRINT_ORIGINAL ? 'left alone' : await clean({ bucket, key })
      console.log(result, key)
    }
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
