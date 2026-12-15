import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import {
  buildUniqueSaleKey,
  extractR2KeyFromUrl,
  getPublicBucketObjectBuffer,
  getR2ObjectBuffer,
  uploadPrivateToR2,
} from '@/lib/r2'

import { renderCertificatePdf, renderThankYouLetterPdf } from './documents/renderSaleDocuments'
import { certificateDataOf, letterDataOf, madeDocumentName } from './saleDocumentData'
import { saleEvent, SYSTEM, type Signer } from './saleEvents'
import { documentsOf, dropFiles, type StoredDocument } from './saleFiles'
import { sendSaleStage, type SaleAttachment } from './saleMail'
import { CHANGED, NOT_FOUND, type SaleResult } from './salePayment'
import { MADE_DOCUMENT_KINDS } from './saleView'

/**
 * The certificate of authenticity and the thank-you letter of a paid sale (docs/unique-sales UQ20):
 * made once, when the buyer pays, kept with the sale's documents, and attached to the artist's "Sold"
 * email. Server only: @react-pdf can't run in the test runner, so the tests read them through the
 * routes.
 */

type Made = { ok: true; files: SaleAttachment[] } | Extract<SaleResult, { ok: false }>
const refuse = (status: 404 | 409 | 502, error: string) => ({ ok: false as const, status, error })

/** The artwork's image for the certificate, as a JPEG no larger than it needs; none if it can't be read. */
async function imageOf(url: string | null): Promise<Buffer | null> {
  const key = url ? extractR2KeyFromUrl(url) : null
  if (!key) return null
  try {
    return await sharp(await getPublicBucketObjectBuffer(key))
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer()
  } catch (error) {
    // The certificate goes without the picture rather than not at all.
    captureError(error, { flow: 'admin', stage: 'sale-certificate-image', level: 'warning' })
    return null
  }
}

/**
 * Makes whichever of the two is missing and keeps it with the sale's documents; the ones already made
 * stay as they are. Returns both, to attach to an email.
 */
export async function ensureSaleDocuments(
  saleId: string,
  signer: Signer,
  now = new Date(),
): Promise<Made> {
  const sale = await prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: {
      ref: true,
      piece: true,
      buyerName: true,
      paidAt: true,
      status: true,
      documents: true,
      updatedAt: true,
      artwork: { select: { imageUrl: true } },
    },
  })
  if (!sale) return refuse(404, NOT_FOUND)
  if (!sale.paidAt || sale.status === 'released') {
    return refuse(409, 'The certificate and the letter are made once the buyer has paid.')
  }

  const files: SaleAttachment[] = []
  const added: StoredDocument[] = []
  try {
    for (const { id: kind } of MADE_DOCUMENT_KINDS) {
      const kept = documentsOf(sale.documents).find((document) => document.kind === kind)
      if (kept) {
        files.push({ filename: kept.name, content: await getR2ObjectBuffer(kept.key) })
        continue
      }
      const pdf =
        kind === 'certificate'
          ? await renderCertificatePdf(
              certificateDataOf(sale, await imageOf(sale.artwork.imageUrl)),
            )
          : await renderThankYouLetterPdf(letterDataOf(sale))
      const key = buildUniqueSaleKey(saleId, 'pdf')
      await uploadPrivateToR2(key, pdf, 'application/pdf')
      const name = madeDocumentName(kind, sale.ref)
      added.push({ id: randomUUID(), kind, key, name, uploadedAt: now.toISOString() })
      files.push({ filename: name, content: pdf })
    }
  } catch (error) {
    await dropFiles(added.map(({ key }) => key))
    captureError(error, { flow: 'admin', stage: 'sale-documents', extra: { saleId } })
    return refuse(502, 'The certificate and the letter couldn’t be made. Try again.')
  }
  if (added.length === 0) return { ok: true, files }

  // Only added to what is there: another change meanwhile reads it again.
  let current = sale
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = documentsOf(current.documents)
    if (before.some(({ kind }) => added.some((one) => one.kind === kind))) {
      // Made at the same moment by the payment and the admin: theirs stay.
      await dropFiles(added.map(({ key }) => key))
      return { ok: true, files }
    }
    const { count } = await prisma.uniqueSale.updateMany({
      where: { id: saleId, updatedAt: current.updatedAt },
      data: { documents: [...before, ...added] },
    })
    if (count > 0) {
      await prisma.uniqueSaleEvent.create({
        data: {
          saleId,
          ...saleEvent(signer, 'document', `Made: ${added.map(({ name }) => name).join(' and ')}.`),
        },
      })
      return { ok: true, files }
    }
    const again = await prisma.uniqueSale.findUnique({
      where: { id: saleId },
      select: { documents: true, updatedAt: true },
    })
    if (!again) break
    current = { ...current, ...again }
  }
  await dropFiles(added.map(({ key }) => key))
  return refuse(409, CHANGED)
}

/**
 * Once the buyer has paid: the two documents, then the "Sold" email, with them attached for the
 * artist. Never throws: the payment is kept whatever happens here, and the record can make them again.
 */
export async function afterPaid(saleId: string): Promise<void> {
  try {
    const made = await ensureSaleDocuments(saleId, SYSTEM)
    if (!made.ok) {
      captureError(new Error(made.error), {
        flow: 'admin',
        stage: 'sale-documents',
        extra: { saleId },
      })
    }
    await sendSaleStage(saleId, 'sold', { attachments: made.ok ? made.files : [] })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-paid', extra: { saleId } })
  }
}
