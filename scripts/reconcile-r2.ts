/**
 * R2 orphan reconciliation.
 *
 * Lists every object in the R2 bucket, gathers every URL the database
 * currently references, and reports keys that exist in R2 but aren't
 * pointed at by any DB row (orphans). Optionally deletes them.
 *
 * Targets one environment per run — the env is read from
 * NEXT_PUBLIC_APP_ENV (same source the app uses), so you load the
 * env file matching the bucket prefix you want to clean.
 *
 * Run (dry-run — safe, never deletes):
 *   npx dotenv -e .env.local -- npx tsx scripts/reconcile-r2.ts
 *
 * Delete in staging (still asks for typed confirmation):
 *   npx dotenv -e .env.local -- npx tsx scripts/reconcile-r2.ts --delete
 *
 * Delete in production (requires BOTH flags + typed confirmation):
 *   npx dotenv -e .env.production -- npx tsx scripts/reconcile-r2.ts --delete --confirm-prod
 *
 * Safety guards built in:
 *  - Dry-run is the default; --delete is required to remove anything.
 *  - Production requires an extra --confirm-prod flag.
 *  - Files modified in the last 24 hours are NEVER deleted, even with
 *    --delete (covers in-flight uploads whose 'complete' step hasn't
 *    fired yet).
 *  - Aborts if the DB returns zero referenced URLs (probably wrong
 *    env file / connection string) or if more than 80% of R2 keys
 *    look orphaned (sanity check against bad data).
 *  - Final stdin prompt requires typing the literal "delete N files"
 *    before any DeleteObject call goes out.
 */

import { createInterface } from 'node:readline/promises'

import { PrismaNeon } from '@prisma/adapter-neon'

import { PrismaClient } from '../src/generated/prisma/client'
import { roomSoundOf } from '../src/lib/exhibitionSound'
import { isPrintPresentationRecord } from '../src/lib/printPresentation/record'
import { extractR2KeyFromUrl, deleteR2KeyDirect } from '../src/lib/r2'

const FRESH_GRACE_HOURS = 24
const MAX_ORPHAN_RATIO = 0.8

const connectionString = process.env.POSTGRES_PRISMA_URL
if (!connectionString) throw new Error('POSTGRES_PRISMA_URL is required')

const adapter = new PrismaNeon({ connectionString })
const prisma = new PrismaClient({ adapter })

function envPrefix(): 'production' | 'staging' {
  return process.env.NEXT_PUBLIC_APP_ENV === 'production' ? 'production' : 'staging'
}

// Determine the env segment of an R2 key.
// Most keys are `<env>/<type>/...`. Originals are `artworks-original/<env>/...`.
// Deliberately NOT read here: `model-requests/<env>/<artworkId>/…`, the scans and models artists
// send with a 3D model request (docs/objects O4). No row points at them (they are listed by
// prefix), so treating them as this env's keys would make every one an orphan; deleting the
// artwork removes them.
function keyEnv(key: string): string | null {
  const parts = key.split('/')
  if (parts[0] === 'artworks-original') return parts[1] ?? null
  return parts[0] ?? null
}

/**
 * The map URLs of a stored light bake (AR-161: `Exhibition.bake`, or the one in
 * `publishedSnapshot.exhibition.bake`). Read leniently — any `maps[].url` string counts — so a
 * record this script can't fully parse still protects its files.
 */
function bakeMapUrls(bake: unknown): string[] {
  const maps = (bake as { maps?: unknown } | null)?.maps
  if (!Array.isArray(maps)) return []
  return maps
    .map((m) => (m as { url?: unknown } | null)?.url)
    .filter((url): url is string => typeof url === 'string')
}

async function collectReferencedKeys(): Promise<Set<string>> {
  // Pull every URL-bearing column from every model that writes to R2.
  // Keep this list in sync with schema.prisma — any new *Url column
  // that targets R2 needs to be added here or its files become
  // orphan candidates on the next run. Checked against the schema
  // 2026-12-14: every file column is here (the JSON ones too —
  // printPresentation, exhibitionSound, bake, publishedSnapshot's bake and sound). Not files:
  // trackingUrl (a carrier's page), Exhibition.url, Slide.exhibitionUrl.
  const [
    artworks,
    media,
    users,
    orders,
    orderItems,
    invoices,
    exhibitions,
    slides,
    pages,
    announcements,
    issues,
    originalSales,
  ] = await Promise.all([
    prisma.artwork.findMany({
      select: {
        imageUrl: true,
        originalImageUrl: true,
        soundUrl: true,
        videoUrl: true,
        // An Object's 3D model (docs/objects O4).
        modelUrl: true,
        // Print presentations (`<env>/presentations/{artworkId}/…`): both stored sizes.
        printPresentation: true,
        // Raw KEYS of private files, as the invoices' below: a master, a raw 3D scan, and how an
        // original is packed with the insurer's approval (docs/unique-sales UQ8).
        originalKey: true,
        rawModelKey: true,
        packingPhotoKeys: true,
        packingApprovalKey: true,
      },
    }),
    // An artwork page's extra images and videos.
    prisma.artworkMedia.findMany({ select: { url: true } }),
    prisma.user.findMany({ select: { profileImageUrl: true, signatureUrl: true } }),
    prisma.printOrder.findMany({ select: { certificateUrl: true } }),
    // One certificate per item.
    prisma.printOrderItem.findMany({ select: { certificateUrl: true } }),
    // Invoice PDFs: a raw KEY, not a URL. They sit in this (public) bucket whenever
    // R2_PRIVATE_BUCKET_NAME is unset.
    prisma.invoice.findMany({ select: { r2Key: true } }),
    prisma.exhibition.findMany({
      select: {
        thumbnailUrl: true,
        bannerUrl: true,
        featuredImageUrl: true,
        // AR-161 light bakes: the draft bake's maps and the published one's (the snapshot).
        bake: true,
        publishedSnapshot: true,
        // Exhibition sound (docs/background-sound): the draft's file and the published one's.
        exhibitionSound: true,
      },
    }),
    // A slide's own phone image beside the main one.
    prisma.slide.findMany({ select: { imageUrl: true, mobileImageUrl: true } }),
    prisma.pageContent.findMany({ select: { bannerImageUrl: true } }),
    prisma.announcement.findMany({ select: { imageUrl: true } }),
    // A newsletter's own pictures, inside its blocks (docs/newsletter N5).
    prisma.newsletterIssue.findMany({ select: { blocks: true } }),
    // The sale of an original keeps its own private files, by KEY (docs/unique-sales UQ9, UQ11).
    prisma.uniqueSale.findMany({ select: { conditionPhotos: true, documents: true } }),
  ])

  const referenced = new Set<string>()
  const add = (url: string | null | undefined) => {
    if (!url) return
    const key = extractR2KeyFromUrl(url)
    if (key) referenced.add(key)
  }

  for (const a of artworks) {
    add(a.imageUrl)
    add(a.originalImageUrl)
    add(a.soundUrl)
    add(a.videoUrl)
    add(a.modelUrl)
    for (const key of [a.originalKey, a.rawModelKey, a.packingApprovalKey, ...a.packingPhotoKeys]) {
      if (key) referenced.add(key)
    }
    if (isPrintPresentationRecord(a.printPresentation)) {
      add(a.printPresentation.urls.large)
      add(a.printPresentation.urls.small)
      // Its photo views (2026-11-20): every view's two sizes, so they're never taken for orphans.
      for (const sizes of Object.values(a.printPresentation.views?.urls ?? {})) {
        add(sizes.large)
        add(sizes.small)
      }
    }
  }
  for (const m of media) add(m.url)
  for (const u of users) {
    add(u.profileImageUrl)
    add(u.signatureUrl)
  }
  for (const o of orders) add(o.certificateUrl)
  for (const i of orderItems) add(i.certificateUrl)
  for (const inv of invoices) if (inv.r2Key) referenced.add(inv.r2Key)
  for (const sale of originalSales) {
    for (const files of [sale.conditionPhotos, sale.documents]) {
      for (const { key } of (files ?? []) as { key: string }[]) referenced.add(key)
    }
  }
  for (const e of exhibitions) {
    add(e.thumbnailUrl)
    add(e.bannerUrl)
    add(e.featuredImageUrl)
    // Every map of the draft bake and of the bake visitors get (`<env>/exhibitions/{id}/bakes/…`).
    const snapshot = e.publishedSnapshot as {
      exhibition?: { bake?: unknown; exhibitionSound?: unknown }
    } | null
    for (const url of bakeMapUrls(e.bake)) add(url)
    for (const url of bakeMapUrls(snapshot?.exhibition?.bake)) add(url)
    add(roomSoundOf(e.exhibitionSound)?.url)
    add(roomSoundOf(snapshot?.exhibition?.exhibitionSound)?.url)
  }
  for (const s of slides) {
    add(s.imageUrl)
    add(s.mobileImageUrl)
  }
  for (const p of pages) add(p.bannerImageUrl)
  for (const a of announcements) add(a.imageUrl)
  for (const issue of issues) {
    for (const block of Array.isArray(issue.blocks) ? issue.blocks : []) {
      const url = block && typeof block === 'object' && 'url' in block ? block.url : null
      if (typeof url === 'string') add(url)
    }
  }

  return referenced
}

async function listR2KeysWithMeta(): Promise<{ key: string; lastModified: Date | null }[]> {
  // listAllR2Keys returns only keys; for the freshness grace window
  // we need LastModified. Re-do the list here with a similar shape
  // but keeping the timestamp. (No need to share with the helper —
  // most callers don't want LastModified.)
  const { S3Client, ListObjectsV2Command } = await import('@aws-sdk/client-s3')
  const r2 = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  })
  const bucket = process.env.R2_BUCKET_NAME!
  const out: { key: string; lastModified: Date | null }[] = []
  let token: string | undefined
  do {
    const res = await r2.send(
      new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key) out.push({ key: obj.Key, lastModified: obj.LastModified ?? null })
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)
  return out
}

async function promptConfirm(expected: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`Type \`${expected}\` to proceed (anything else aborts): `)
  rl.close()
  return answer.trim() === expected
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const doDelete = args.has('--delete')
  const confirmProd = args.has('--confirm-prod')
  const env = envPrefix()

  console.log('━'.repeat(72))
  console.log(`R2 reconciliation — env: ${env.toUpperCase()}`)
  console.log(`Mode: ${doDelete ? 'DELETE (will remove orphans)' : 'DRY-RUN (no changes)'}`)
  console.log('━'.repeat(72))

  if (env === 'production' && doDelete && !confirmProd) {
    console.error(
      '\nRefusing to delete in production without --confirm-prod. ' +
        'Run again with both flags if this is really intended.',
    )
    process.exit(1)
  }

  console.log('\nGathering referenced URLs from DB…')
  const referenced = await collectReferencedKeys()
  console.log(`  → ${referenced.size} R2-pointing URLs in DB`)
  if (referenced.size === 0) {
    console.error(
      '\nDB returned ZERO referenced R2 URLs. That almost certainly means ' +
        'the script is connected to the wrong database. Aborting before any delete.',
    )
    process.exit(1)
  }

  console.log('\nListing R2 keys (paginated)…')
  const allKeys = await listR2KeysWithMeta()
  console.log(`  → ${allKeys.length} total keys in bucket`)

  const envKeys = allKeys.filter(({ key }) => keyEnv(key) === env)
  console.log(`  → ${envKeys.length} keys in env "${env}"`)

  const now = Date.now()
  const freshnessCutoff = now - FRESH_GRACE_HOURS * 60 * 60 * 1000

  const orphans: { key: string; lastModified: Date | null }[] = []
  const skippedFresh: { key: string; lastModified: Date | null }[] = []
  for (const item of envKeys) {
    if (referenced.has(item.key)) continue
    if (item.lastModified && item.lastModified.getTime() > freshnessCutoff) {
      skippedFresh.push(item)
      continue
    }
    orphans.push(item)
  }

  console.log('\n── Summary ─────────────────────────────────────────────────────────')
  console.log(`  Total in env:         ${envKeys.length}`)
  console.log(`  Referenced by DB:     ${envKeys.length - orphans.length - skippedFresh.length}`)
  console.log(`  Skipped (< ${FRESH_GRACE_HOURS}h old):  ${skippedFresh.length}`)
  console.log(`  Orphans (deletable):  ${orphans.length}`)

  if (envKeys.length > 0) {
    const ratio = orphans.length / envKeys.length
    if (ratio > MAX_ORPHAN_RATIO && doDelete) {
      console.error(
        `\nRefusing to delete: ${(ratio * 100).toFixed(0)}% of keys look orphaned ` +
          `(threshold ${(MAX_ORPHAN_RATIO * 100).toFixed(0)}%). ` +
          'This is almost certainly a bad config — wrong DB, wrong bucket, or wrong env. ' +
          'Re-run with the right env file or fix the ratio threshold.',
      )
      process.exit(1)
    }
  }

  if (orphans.length === 0) {
    console.log('\nNo orphans to clean up. Done.')
    return
  }

  // Sort by lastModified ascending for readable output.
  orphans.sort((a, b) => {
    const ta = a.lastModified?.getTime() ?? 0
    const tb = b.lastModified?.getTime() ?? 0
    return ta - tb
  })

  console.log('\n── Orphan keys ─────────────────────────────────────────────────────')
  for (const { key, lastModified } of orphans) {
    const stamp = lastModified ? lastModified.toISOString() : 'unknown'
    console.log(`  ${stamp}  ${key}`)
  }

  if (!doDelete) {
    console.log('\nDry-run complete. Re-run with --delete to remove the above.')
    return
  }

  const confirmPhrase = `delete ${orphans.length} files in ${env}`
  console.log(`\nAbout to delete ${orphans.length} object(s) from "${env}".`)
  const confirmed = await promptConfirm(confirmPhrase)
  if (!confirmed) {
    console.log('Aborted. No files were deleted.')
    return
  }

  console.log('\nDeleting…')
  let ok = 0
  let failed = 0
  for (const { key } of orphans) {
    try {
      await deleteR2KeyDirect(key)
      ok++
    } catch (err) {
      failed++
      console.error(`  ✗ ${key}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  console.log(`\nDone. Deleted: ${ok}, Failed: ${failed}`)
}

main()
  .catch((err) => {
    console.error('Reconciliation failed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
