import type { Actor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { canDeleteInquiries } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { INQUIRY_ABOUT, isInquiryAbout } from '@/lib/uniqueSales/publicOriginal'

import type { InquiryInput } from './validateInquiry'

/**
 * What buyers ask from an artwork's page, kept for Admin › Sales › Inquiries (docs/unique-sales UQ10),
 * besides the email the gallery gets. Server only.
 */

/** Never stops the email: an inquiry that can't be stored still reaches the gallery. */
export async function storeInquiry(input: InquiryInput): Promise<void> {
  try {
    const artwork = input.artworkSlug
      ? await prisma.artwork.findFirst({
          where: { slug: input.artworkSlug },
          select: { id: true, uniqueEnabled: true, originalStatus: true },
        })
      : null
    await prisma.inquiry.create({
      data: {
        artworkId: artwork?.id ?? null,
        name: input.fullName,
        email: input.email,
        phone: input.phone || null,
        message: input.message || null,
        about: input.about ?? null,
        artworkStatusAtInquiry: artwork?.uniqueEnabled ? artwork.originalStatus : null,
      },
      select: { id: true },
    })
  } catch (error) {
    captureError(error, { flow: 'content', stage: 'inquiry-store' })
  }
}

export type InquiryRow = {
  id: string
  createdAt: string
  name: string
  email: string
  phone: string | null
  message: string | null
  /** "The original", or null: a general question. */
  about: string | null
  artwork: { title: string; artist: string } | null
  handledAt: string | null
  sale: { id: string; ref: string } | null
  /** A sale can start from it: its piece is approved and available. */
  canStart: boolean
}

const SELECT = {
  id: true,
  createdAt: true,
  name: true,
  email: true,
  phone: true,
  message: true,
  about: true,
  handledAt: true,
  sale: { select: { id: true, ref: true } },
  artwork: {
    select: {
      id: true,
      title: true,
      name: true,
      uniqueEnabled: true,
      uniqueReview: true,
      originalStatus: true,
      user: { select: { name: true, lastName: true } },
    },
  },
} as const

/** The ones to answer first, then the newest. */
export async function listInquiries(): Promise<InquiryRow[]> {
  const inquiries = await prisma.inquiry.findMany({
    orderBy: [{ handledAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
    take: 500,
    select: SELECT,
  })
  return inquiries.map(({ artwork, ...inquiry }) => ({
    id: inquiry.id,
    createdAt: inquiry.createdAt.toISOString(),
    name: inquiry.name,
    email: inquiry.email,
    phone: inquiry.phone,
    message: inquiry.message,
    about: isInquiryAbout(inquiry.about) ? INQUIRY_ABOUT[inquiry.about] : null,
    artwork: artwork && {
      title: artwork.title || artwork.name,
      artist: `${artwork.user.name} ${artwork.user.lastName}`.trim(),
    },
    handledAt: inquiry.handledAt?.toISOString() ?? null,
    sale: inquiry.sale,
    canStart:
      inquiry.sale === null &&
      artwork !== null &&
      artwork.uniqueEnabled &&
      artwork.uniqueReview === 'approved' &&
      artwork.originalStatus === 'available',
  }))
}

export const countToAnswer = (): Promise<number> =>
  prisma.inquiry.count({ where: { handledAt: null } })

/** Ticked or unticked by any admin: it's the gallery's to-do list. False when it's gone. */
export async function setInquiryHandled(id: string, handled: boolean): Promise<boolean> {
  const { count } = await prisma.inquiry.updateMany({
    where: { id },
    data: { handledAt: handled ? new Date() : null },
  })
  return count === 1
}

/**
 * Deletes an inquiry for good, when who sent it asks us to (owner, 2026-12-15). The super admin only,
 * checked here whatever the caller did. A sale it led to keeps its own record. The audit log keeps
 * that it happened, on which artwork and when it was asked: never who asked, nor what.
 */
export async function deleteInquiry(
  actor: Actor | null,
  id: string,
): Promise<'deleted' | 'refused' | 'gone'> {
  if (!actor || !canDeleteInquiries(actor)) return 'refused'
  const inquiry = await prisma.inquiry.findUnique({
    where: { id },
    select: {
      createdAt: true,
      sale: { select: { ref: true } },
      artwork: { select: { id: true, title: true, name: true } },
    },
  })
  if (!inquiry) return 'gone'
  const { count } = await prisma.inquiry.deleteMany({ where: { id } })
  if (count === 0) return 'gone'
  const { artwork, sale, createdAt } = inquiry
  await recordAudit(actor, {
    action: 'inquiry.delete',
    record: artwork
      ? { type: 'artwork', id: artwork.id, label: artwork.title || artwork.name }
      : undefined,
    details: {
      asked: createdAt.toISOString().slice(0, 10),
      ...(sale && { sale: sale.ref }),
    },
  })
  return 'deleted'
}

/** Who asked, to fill in a new sale. */
export async function readInquiryForSale(id: string) {
  const inquiry = await prisma.inquiry.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, phone: true, message: true, artworkId: true },
  })
  return inquiry
}
export type InquiryForSale = NonNullable<Awaited<ReturnType<typeof readInquiryForSale>>>
