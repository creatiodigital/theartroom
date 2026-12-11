/**
 * `pnpm guide:seed <handler>/<exhibition-url>`: creates or rebuilds the Guide demo
 * (docs/artist-guide/README.md, "The owner makes nothing"): a dedicated demo artist, and a copy of
 * one dev exhibition (the source, named by the argument: never fixed in code) with its works, wall
 * guides and stored bake, which the guide's screenshots and clips start from (`pnpm guide:shots`).
 *
 * - Dev database only: refuses when .env.local points at production's database, or the app's
 *   environment is production.
 * - Idempotent: the demo's ids are derived from the source's, so a rebuild writes the same rows
 *   and points at the same file copies. Everything the demo artist had is removed first (database
 *   rows only, never a file), so the demo always starts from the source's state.
 * - Files: every file the copy names is the demo's own copy (R2 CopyObject, never overwriting),
 *   laid out under the demo's ids as the app expects (a bake under its exhibition, a presentation
 *   under its work), so deleting anything in the demo never touches the source's files.
 * - The bake comes along only when it is current for the source room; its fingerprint is then
 *   recomputed for the demo's ids (the same room). Otherwise the demo has none and needs one bake.
 * - The demo is never published, and its artist has no usable password: `guide:shots` sets a
 *   fresh one each run. Its email is on `.invalid` (RFC 2606), which no mail can ever reach.
 *
 *   npx dotenv -e .env.local -- npx tsx scripts/guide/seed.ts <handler>/<exhibition-url>
 */
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'

import { CopyObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'

import { Prisma } from '@/generated/prisma/client'
import { loadBakeFingerprint } from '@/lib/bake/loadBakeFingerprint'
import prisma from '@/lib/prisma'

import { DEMO } from './demo'

type Row = Record<string, unknown>

// ── Safety ───────────────────────────────────────────────────────────────────

function refuseProduction() {
  if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
    throw new Error('guide:seed runs on the dev database only (NEXT_PUBLIC_APP_ENV is production).')
  }
  const prodEnv = path.join(process.cwd(), '.env.db.prod')
  if (!existsSync(prodEnv)) return
  const prodUrl = readFileSync(prodEnv, 'utf8')
    .split('\n')
    .find((line) => line.startsWith('POSTGRES_PRISMA_URL='))
    ?.slice('POSTGRES_PRISMA_URL='.length)
    .trim()
    .replace(/^["']|["']$/g, '')
  if (prodUrl && prodUrl === process.env.POSTGRES_PRISMA_URL) {
    throw new Error('.env.local points at the PRODUCTION database: guide:seed runs on dev only.')
  }
}

// ── Ids: the demo's are derived from the source's, so a rebuild is the same ──

/** A UUID derived from the source row's id (stable across runs). */
export function demoId(sourceId: string): string {
  const h = createHash('sha256').update(`${DEMO.handler}:${sourceId}`).digest('hex')
  const variant = (8 + (parseInt(h[16], 16) & 3)).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// ── R2 ───────────────────────────────────────────────────────────────────────

function env(key: string): string {
  const value = process.env[key]
  if (!value) throw new Error(`${key} missing: run with .env.local (see the header)`)
  return value
}

type Bucket = 'public' | 'private'
type Copy = { bucket: Bucket; src: string; dest: string }

/** Bare keys in these columns live in the private bucket (masters, raw models). */
const PRIVATE_KEY_COLUMNS = new Set(['originalKey', 'rawModelKey'])
const DEV_KEY = /^(artworks-original\/)?staging\//
const JSON_COLUMNS: Record<string, string[]> = {
  Exhibition: [
    'publishedSnapshot',
    'bake',
    'trackLampSettings',
    'panelSettings',
    'benchSettings',
    'floorLayout',
    'autofocusGroups',
  ],
  Artwork: ['printOptions', 'printRecommendations', 'printPresentation', 'modelBoundsCm'],
}

class DemoCopy {
  readonly ids = new Map<string, string>()
  readonly copies = new Map<string, Copy>()
  constructor(private readonly publicUrl: string) {}

  id(sourceId: string): string {
    if (!this.ids.has(sourceId)) this.ids.set(sourceId, demoId(sourceId))
    return this.ids.get(sourceId)!
  }

  private swapIds(s: string): string {
    let out = s
    for (const [from, to] of this.ids) if (out.includes(from)) out = out.split(from).join(to)
    return out
  }

  /** The demo's own key for a source file: the same layout under the demo's ids, never the same key. */
  private destKey(key: string): string {
    let dest = this.swapIds(key)
    if (dest === key) dest = key.replace(DEV_KEY, `$1staging/${DEMO.handler}/`)
    if (!DEV_KEY.test(dest) || dest === key) throw new Error(`refusing destination ${dest}`)
    return dest
  }

  private file(value: string, bucket: Bucket): string {
    const isUrl = value.startsWith(`${this.publicUrl}/`)
    const key = isUrl ? value.slice(this.publicUrl.length + 1) : value
    if (/(^|\/)production\//.test(key)) {
      throw new Error(`the source names a production file (${key}): dev must never point at one`)
    }
    if (!DEV_KEY.test(key)) return value
    if (/[?#]/.test(key)) throw new Error(`query in a file address: ${value}`)
    const dest = this.destKey(key)
    this.copies.set(`${bucket}:${key}`, { bucket, src: key, dest })
    return isUrl ? `${this.publicUrl}/${dest}` : dest
  }

  /** Any value: files → the demo's copies, ids → the demo's ids. */
  value(v: unknown, column?: string): unknown {
    if (typeof v === 'string') {
      const isFile = v.startsWith(`${this.publicUrl}/`) || DEV_KEY.test(v)
      if (isFile)
        return this.file(v, column && PRIVATE_KEY_COLUMNS.has(column) ? 'private' : 'public')
      return this.swapIds(v)
    }
    if (Array.isArray(v)) return v.map((x) => this.value(x))
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [this.swapIds(k), this.value(x)]))
    }
    return v
  }

  /** A source row → the demo's row: every column through `value`, then the overrides as given. */
  row(model: string, row: Row, overrides: Row): Row {
    const out: Row = {}
    for (const [k, v] of Object.entries({ ...row, ...overrides })) {
      const json = JSON_COLUMNS[model]?.includes(k)
      if (v === null) out[k] = json ? Prisma.DbNull : null
      else out[k] = k in overrides ? v : this.value(v, k)
    }
    return out
  }
}

async function copyFiles(copies: Copy[]): Promise<{ copied: number; kept: number }> {
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env('R2_ACCESS_KEY_ID'),
      secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    },
  })
  const buckets: Record<Bucket, string> = {
    public: env('R2_BUCKET_NAME'),
    private: process.env.R2_PRIVATE_BUCKET_NAME || env('R2_BUCKET_NAME'),
  }
  const size = async (bucket: Bucket, key: string): Promise<number | null> => {
    try {
      const r = await s3.send(new HeadObjectCommand({ Bucket: buckets[bucket], Key: key }))
      return r.ContentLength ?? 0
    } catch (e) {
      const err = e as { $metadata?: { httpStatusCode?: number }; name?: string }
      if (err.$metadata?.httpStatusCode === 404 || err.name === 'NotFound') return null
      throw e
    }
  }
  let copied = 0
  let kept = 0
  let next = 0
  const worker = async () => {
    while (next < copies.length) {
      const c = copies[next++]
      const [src, dest] = await Promise.all([size(c.bucket, c.src), size(c.bucket, c.dest)])
      if (src === null) throw new Error(`source file missing: ${c.src}`)
      if (dest !== null) {
        if (dest !== src)
          throw new Error(`${c.dest} exists with another size: refusing to overwrite`)
        kept++
        continue
      }
      await s3.send(
        new CopyObjectCommand({
          Bucket: buckets[c.bucket],
          Key: c.dest,
          CopySource: `${buckets[c.bucket]}/${c.src.split('/').map(encodeURIComponent).join('/')}`,
        }),
      )
      if ((await size(c.bucket, c.dest)) !== src) throw new Error(`copy check failed: ${c.dest}`)
      copied++
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return { copied, kept }
}

// ── Seed ─────────────────────────────────────────────────────────────────────

async function main() {
  refuseProduction()
  const [handler, url] = (process.argv[2] ?? '').split('/')
  if (!handler || !url) {
    throw new Error(
      'usage: pnpm guide:seed <handler>/<exhibition-url> (the dev exhibition to copy)',
    )
  }
  if (handler === DEMO.handler) throw new Error('the source must be another artist’s exhibition')

  const raw = <T = Row>(sql: string, ...params: unknown[]) =>
    prisma.$queryRawUnsafe<T[]>(sql, ...params)
  const [source] = await raw(
    `select e.* from "Exhibition" e join "User" u on u.id = e."userId" where u.handler = $1 and e.url = $2`,
    handler,
    url,
  )
  if (!source) throw new Error(`no exhibition ${handler}/${url} on this database`)
  const sourceId = String(source.id)
  const guides = await raw(`select * from "WallGuide" where "exhibitionId" = $1`, sourceId)
  const sections = await raw(
    `select * from "ExhibitionSection" where "exhibitionId" = $1`,
    sourceId,
  )
  const allPlaced = await raw(
    `select * from "ExhibitionArtwork" where "exhibitionId" = $1`,
    sourceId,
  )
  const allIds = [...new Set(allPlaced.map((p) => String(p.artworkId)))]
  const allWorks = await raw(
    `select * from "Artwork" where id in (${allIds.map((_, i) => `$${i + 1}`).join(',') || 'null'})`,
    ...allIds,
  )
  // An empty placeholder left in the source (an image work with no picture, on no wall) would be a
  // blank box in the library pictures: left out. Nothing hung changes, so the bake still fits.
  const onAWall = new Set(allPlaced.filter((p) => p.wallId).map((p) => String(p.artworkId)))
  const works = allWorks.filter(
    (w) => w.imageUrl || w.artworkType !== 'image' || onAWall.has(String(w.id)),
  )
  const workIds = works.map((w) => String(w.id))
  const placed = allPlaced.filter((p) => workIds.includes(String(p.artworkId)))
  const inWorks = `(${workIds.map((_, i) => `$${i + 1}`).join(',') || 'null'})`
  const media = await raw(
    `select * from "ArtworkMedia" where "artworkId" in ${inWorks}`,
    ...workIds,
  )
  const variants = await raw(
    `select * from "LimitedVariant" where "artworkId" in ${inWorks}`,
    ...workIds,
  )

  const sourceBake = source.bake as { fingerprint?: string } | null
  const bakeCurrent =
    !!sourceBake && sourceBake.fingerprint === (await loadBakeFingerprint(sourceId))

  // The demo artist: created once, reset on every run.
  const artist = await prisma.user.upsert({
    where: { handler: DEMO.handler },
    create: {
      handler: DEMO.handler,
      name: DEMO.name,
      lastName: DEMO.lastName,
      email: DEMO.email,
      biography: '',
      userType: 'artist',
    },
    update: { name: DEMO.name, lastName: DEMO.lastName, email: DEMO.email, userType: 'artist' },
    select: { id: true },
  })

  const copy = new DemoCopy(env('R2_PUBLIC_URL').replace(/\/$/, ''))
  for (const r of [source, ...guides, ...sections, ...placed, ...works, ...media, ...variants]) {
    copy.id(String(r.id))
  }
  const exhibitionId = copy.id(sourceId)
  const data = {
    works: works.map((w) =>
      copy.row('Artwork', w, {
        id: copy.id(String(w.id)),
        userId: artist.id,
        slug: `${w.slug}-${DEMO.handler}`,
      }),
    ),
    media: media.map((m) =>
      copy.row('ArtworkMedia', m, {
        id: copy.id(String(m.id)),
        artworkId: copy.id(String(m.artworkId)),
      }),
    ),
    variants: variants.map((v) =>
      copy.row('LimitedVariant', v, {
        id: copy.id(String(v.id)),
        artworkId: copy.id(String(v.artworkId)),
      }),
    ),
    exhibition: copy.row('Exhibition', source, {
      id: exhibitionId,
      userId: artist.id,
      handler: DEMO.handler,
      url: `${url}-${DEMO.handler}`,
      bake: bakeCurrent ? copy.value(source.bake) : Prisma.DbNull,
      publishedSnapshot: Prisma.DbNull,
      published: false,
      spacePublished: false,
      publishedAt: null,
      hasPendingChanges: false,
      previewEnabled: false,
      previewToken: null,
    }),
    sections: sections.map((s) =>
      copy.row('ExhibitionSection', s, { id: copy.id(String(s.id)), exhibitionId }),
    ),
    guides: guides.map((g) =>
      copy.row('WallGuide', g, { id: copy.id(String(g.id)), exhibitionId }),
    ),
    placed: placed.map((p) =>
      copy.row('ExhibitionArtwork', p, {
        id: copy.id(String(p.id)),
        exhibitionId,
        artworkId: copy.id(String(p.artworkId)),
        sectionId: p.sectionId ? copy.id(String(p.sectionId)) : null,
      }),
    ),
  }
  for (const k of ['featuredImageUrl', 'bannerUrl', 'thumbnailUrl']) {
    if (typeof source[k] === 'string') data.exhibition[k] = copy.value(source[k], k)
  }

  // Files first: the rows below may only name files that exist.
  const files = await copyFiles([...copy.copies.values()])

  await prisma.$transaction(
    async (tx) => {
      // Everything the demo artist had: its exhibitions (placements, sections and guides go with
      // them) and its works (media and sizes go with them). Rows only, never a file.
      await tx.exhibition.deleteMany({ where: { userId: artist.id } })
      await tx.artwork.deleteMany({ where: { userId: artist.id } })
      await tx.artwork.createMany({ data: data.works as Prisma.ArtworkCreateManyInput[] })
      if (data.media.length) {
        await tx.artworkMedia.createMany({
          data: data.media as Prisma.ArtworkMediaCreateManyInput[],
        })
      }
      if (data.variants.length) {
        await tx.limitedVariant.createMany({
          data: data.variants as Prisma.LimitedVariantCreateManyInput[],
        })
      }
      await tx.exhibition.create({ data: data.exhibition as Prisma.ExhibitionUncheckedCreateInput })
      if (data.sections.length) {
        await tx.exhibitionSection.createMany({
          data: data.sections as Prisma.ExhibitionSectionCreateManyInput[],
        })
      }
      if (data.guides.length) {
        await tx.wallGuide.createMany({ data: data.guides as Prisma.WallGuideCreateManyInput[] })
      }
      await tx.exhibitionArtwork.createMany({
        data: data.placed as Prisma.ExhibitionArtworkCreateManyInput[],
      })
    },
    { timeout: 120_000, maxWait: 20_000 },
  )

  // The same room under the demo's ids: the bake's fingerprint follows.
  if (bakeCurrent) {
    const row = await prisma.exhibition.findUniqueOrThrow({
      where: { id: exhibitionId },
      select: { bake: true },
    })
    const fingerprint = await loadBakeFingerprint(exhibitionId)
    await prisma.exhibition.update({
      where: { id: exhibitionId },
      data: { bake: { ...(row.bake as Row), fingerprint } as Prisma.InputJsonValue },
    })
  }

  console.log(
    [
      `Guide demo rebuilt from ${handler}/${url}:`,
      `  artist ${DEMO.handler}, ${works.length} works, ${placed.length} placed, ${guides.length} wall guides`,
      `  files: ${files.copied} copied, ${files.kept} already there`,
      bakeCurrent
        ? '  bake: copied, current'
        : '  bake: NONE (the source’s bake is out of date or missing): the demo needs one bake',
      `  editor: /exhibitions/${DEMO.handler}/${url}-${DEMO.handler}/edit`,
    ].join('\n'),
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
