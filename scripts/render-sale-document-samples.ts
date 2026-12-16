/**
 * Renders the certificate of authenticity and the thank-you letter of a sold original (docs/unique-sales
 * UQ20) with a made-up piece, into docs/unique-sales/samples/, for the owner to review the wording.
 * No database, no storage.
 *
 *   npx tsx scripts/render-sale-document-samples.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'

import {
  renderCertificatePdf,
  renderThankYouLetterPdf,
} from '@/lib/uniqueSales/documents/renderSaleDocuments'

const OUT = path.join(process.cwd(), 'docs', 'unique-sales', 'samples')

/** A made-up picture: a soft field of color, no artist's work. */
async function picture(): Promise<Buffer> {
  const width = 1200
  const height = 900
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3
      pixels[at] = 120 + Math.round((70 * x) / width)
      pixels[at + 1] = 135 + Math.round((40 * y) / height)
      pixels[at + 2] = 150 - Math.round((50 * x) / width)
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer()
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const soldOn = new Date('2026-12-15T10:00:00Z')
  writeFileSync(
    path.join(OUT, 'certificate-of-authenticity.pdf'),
    await renderCertificatePdf({
      title: 'Salt Garden',
      artistName: 'Ana Ferreira',
      year: '2024',
      medium: 'Oil on linen',
      heightCm: 64,
      widthCm: 38,
      depthCm: 3,
      ref: 'UP-0042',
      soldOn,
      image: await picture(),
    }),
  )
  writeFileSync(
    path.join(OUT, 'thank-you-letter.pdf'),
    await renderThankYouLetterPdf({
      title: 'Salt Garden',
      artistName: 'Ana Ferreira',
      buyerFirstName: 'Clara',
      date: soldOn,
    }),
  )
  console.log(`Written to ${OUT}`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
