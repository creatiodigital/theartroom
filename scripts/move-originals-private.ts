/**
 * docs/gallerists G5 (decision 7): move the masters from before G5 to the private bucket.
 *
 * Since G5 a new master is uploaded straight to the private bucket (`Artwork.originalKey`). The ones
 * from before still live on the public bucket (`originalImageUrl`, protected only by an unguessable
 * address, never sent to anyone but an admin). This moves them, in two phases you run separately,
 * so nothing is lost before you've checked:
 *
 *  1. `--apply`: each master is COPIED into the private bucket under the G5 layout
 *     (`<env>/originals/<artworkId>/<uuid>.<ext>`), the copy's size checked against the original,
 *     and the artwork pointed at it (`originalKey`). The public copy stays, and so does
 *     `originalImageUrl`: everything already reads the private one first (Download original, the
 *     order page), so the site works the same.
 *  2. `--delete-public`: for every artwork that has both, the private copy's size is checked again,
 *     the public copy deleted and `originalImageUrl` cleared. Only after you've looked at a few
 *     downloads from phase 1.
 *
 * Without a flag it's a dry run: it lists what each phase would do. Idempotent: re-running a phase
 * skips what's done. Run per environment with that environment's env (the key prefix follows
 * NEXT_PUBLIC_APP_ENV, the buckets follow R2_BUCKET_NAME / R2_PRIVATE_BUCKET_NAME):
 *
 *   npx dotenv -e .env.local -- npx tsx scripts/move-originals-private.ts                  # dry run
 *   npx dotenv -e .env.local -- npx tsx scripts/move-originals-private.ts --apply          # phase 1
 *   npx dotenv -e .env.local -- npx tsx scripts/move-originals-private.ts --delete-public  # phase 2
 *
 * A master whose address isn't on R2 (an old Vercel Blob URL, a test fixture) is listed and left
 * alone.
 */

import prisma from '@/lib/prisma'
import {
  buildPrivateOriginalKey,
  copyPublicToPrivate,
  deleteR2KeyDirect,
  extractR2KeyFromUrl,
  getPrivateR2ObjectSize,
  getR2ObjectSize,
} from '@/lib/r2'

const MB = 1024 * 1024
const mb = (bytes: number | null) => (bytes === null ? '?' : `${(bytes / MB).toFixed(1)} MB`)

async function copyPhase(apply: boolean) {
  const rows = await prisma.artwork.findMany({
    where: { originalImageUrl: { not: null }, originalKey: null },
    select: { id: true, slug: true, title: true, originalImageUrl: true, originalSizeBytes: true },
    orderBy: { createdAt: 'asc' },
  })
  if (rows.length === 0) {
    console.log('Phase 1: nothing to copy. Every master is already in the private bucket.')
    return
  }
  const total = rows.reduce((sum, r) => sum + (r.originalSizeBytes ?? 0), 0)
  console.log(`Phase 1: ${rows.length} master(s) on the public bucket, about ${mb(total)}.`)

  let copied = 0
  for (const row of rows) {
    const sourceKey = extractR2KeyFromUrl(row.originalImageUrl!)
    if (!sourceKey) {
      console.log(`  skip  ${row.slug}  (not on R2: ${row.originalImageUrl})`)
      continue
    }
    const ext = sourceKey.split('.').pop()?.toLowerCase() ?? 'jpg'
    if (!apply) {
      console.log(`  copy  ${row.slug}  ${mb(row.originalSizeBytes)}  ${sourceKey}`)
      continue
    }
    const sourceSize = await getR2ObjectSize(sourceKey)
    if (sourceSize === null) {
      console.log(`  MISSING  ${row.slug}  ${sourceKey} isn't on the public bucket: left alone`)
      continue
    }
    const destKey = buildPrivateOriginalKey(row.id, ext)
    await copyPublicToPrivate(sourceKey, destKey)
    const copySize = await getPrivateR2ObjectSize(destKey)
    if (copySize !== sourceSize) {
      console.log(`  FAILED  ${row.slug}  copy is ${mb(copySize)}, original ${mb(sourceSize)}: not used`)
      continue
    }
    // Only if nothing else wrote a master meanwhile (a new upload wins).
    const { count } = await prisma.artwork.updateMany({
      where: { id: row.id, originalKey: null, originalImageUrl: row.originalImageUrl },
      data: { originalKey: destKey },
    })
    if (count === 1) {
      copied += 1
      console.log(`  done  ${row.slug}  ${mb(copySize)}`)
    } else {
      console.log(`  skip  ${row.slug}  (changed meanwhile; the copy ${destKey} is unused)`)
    }
  }
  console.log(
    apply
      ? `\nPhase 1: ${copied} master(s) copied. The public copies stay until --delete-public.`
      : '\nDry run. Re-run with --apply to copy them.',
  )
}

async function deletePhase(apply: boolean) {
  const rows = await prisma.artwork.findMany({
    where: { originalImageUrl: { not: null }, originalKey: { not: null } },
    select: { id: true, slug: true, originalImageUrl: true, originalKey: true },
    orderBy: { createdAt: 'asc' },
  })
  if (rows.length === 0) {
    console.log('Phase 2: nothing to delete. No artwork has both a public and a private master.')
    return
  }
  console.log(`Phase 2: ${rows.length} master(s) with a private copy and a public one.`)

  let deleted = 0
  for (const row of rows) {
    const publicKey = extractR2KeyFromUrl(row.originalImageUrl!)
    if (!publicKey) {
      console.log(`  skip  ${row.slug}  (public address not on R2)`)
      continue
    }
    const [publicSize, privateSize] = await Promise.all([
      getR2ObjectSize(publicKey),
      getPrivateR2ObjectSize(row.originalKey!),
    ])
    if (privateSize === null || (publicSize !== null && privateSize !== publicSize)) {
      console.log(
        `  KEEP  ${row.slug}  private ${mb(privateSize)} vs public ${mb(publicSize)}: not deleted`,
      )
      continue
    }
    if (!apply) {
      console.log(`  delete public  ${row.slug}  ${publicKey}`)
      continue
    }
    if (publicSize !== null) await deleteR2KeyDirect(publicKey)
    await prisma.artwork.update({ where: { id: row.id }, data: { originalImageUrl: null } })
    deleted += 1
    console.log(`  done  ${row.slug}`)
  }
  console.log(
    apply
      ? `\nPhase 2: ${deleted} public ${deleted === 1 ? 'copy' : 'copies'} deleted.`
      : '\nDry run. Re-run with --delete-public to delete them.',
  )
}

async function main() {
  const deletePublic = process.argv.includes('--delete-public')
  const apply = process.argv.includes('--apply')
  if (deletePublic) {
    await deletePhase(true)
    return
  }
  await copyPhase(apply)
  if (!apply) {
    console.log('')
    await deletePhase(false)
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
