import { EMAIL_BRAND } from '@/lib/emails/brand'
import {
  renderSaleAlertEmail,
  renderSaleStageEmail,
  type SaleStage,
} from '@/lib/emails/originalSale'
import { ADMIN_EMAIL_TO } from '@/lib/emails/recipients'
import { sendEmail, type Attachment } from '@/lib/emails/sendEmail'
import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { signAnswerToken } from './artistAnswerLink'
import { saleChecklist } from './packingChecklist'
import { shipsAsParcel, type DeliveryMethod } from './sale'

/**
 * Who is told at each stage of an original's sale (docs/unique-sales UQ18, UQ22): the artist, their
 * gallerist while she manages them, and the gallery when the artist answers. Only the artist's copy
 * has the answer link; only the gallerist's has her cut. No buyer, no address in any of them. Server
 * only, no sign-in code: the hourly job and the tests run it.
 */

export type SaleAttachment = Attachment
export type SaleMessage = {
  to: string
  /** Who it's for. */
  reader: 'artist' | 'gallerist' | 'gallery'
  subject: string
  html: string
  attachments?: Attachment[]
}

/** The gallery's alert when the artist answers, or doesn't. */
export type SaleMailKind = SaleStage | 'gallery'

const ALERT: Partial<Record<string, 'available' | 'not_available' | 'no_answer'>> = {
  available: 'available',
  not_available: 'not_available',
  no_answer: 'no_answer',
}

export const answerUrl = (token: string) =>
  `${EMAIL_BRAND.siteUrl}/original-sale/answer?token=${token}`

/**
 * What each would get, in order: the artist, then their gallerist. `attachments` go to the artist's
 * "Sold" email only: the certificate and the thank-you letter (UQ20).
 */
export async function saleStageMessages(
  saleId: string,
  kind: SaleMailKind,
  attachments: Attachment[] = [],
): Promise<SaleMessage[]> {
  const person = { name: true, lastName: true, email: true } as const
  const sale = await prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: {
      ref: true,
      piece: true,
      artistCents: true,
      artistAskedAt: true,
      artistAnswerBy: true,
      artistAnswer: true,
      pickupDate: true,
      returnsUntil: true,
      deliveryMethod: true,
      galleristCents: true,
      galleristUser: { select: { ...person, galleristStatus: true, galleristCutEnabled: true } },
      artwork: { select: { packingApprovedAt: true } },
      artistUser: {
        select: {
          ...person,
          managedBy: { select: { ...person, galleristStatus: true, galleristCutEnabled: true } },
        },
      },
    },
  })
  if (!sale) return []
  const piece = sale.piece as { title?: string; artistName?: string }
  const title = piece.title ?? ''
  const artistName =
    piece.artistName ?? `${sale.artistUser.name} ${sale.artistUser.lastName}`.trim()

  if (kind === 'gallery') {
    const answer = sale.artistAnswer ? ALERT[sale.artistAnswer] : undefined
    if (!answer) return []
    return [
      {
        to: ADMIN_EMAIL_TO,
        reader: 'gallery',
        ...renderSaleAlertEmail({
          answer,
          artistName,
          title,
          ref: sale.ref,
          recordUrl: `${EMAIL_BRAND.siteUrl}/admin/unique-pieces/sales/${saleId}`,
        }),
      },
    ]
  }

  const secret = feedbackSecret()
  const asking = kind === 'ask' || kind === 'reminder'
  const token =
    asking && secret && sale.artistAskedAt
      ? signAnswerToken(saleId, sale.artistAskedAt, secret)
      : null
  const shared = {
    stage: kind,
    artistName,
    title,
    ref: sale.ref,
    artistCents: sale.artistCents,
    answerBy: sale.artistAnswerBy,
    pickupDate: sale.pickupDate,
    returnsUntil: sale.returnsUntil,
    checklist: kind === 'sold' ? saleChecklist(sale).map(({ label }) => label) : undefined,
    delivery: shipsAsParcel(sale.deliveryMethod as DeliveryMethod)
      ? (sale.deliveryMethod as 'courier' | 'artist_ships')
      : ('in_person' as const),
  }
  const attach = kind === 'sold' ? attachments : []

  // Frozen at payment; before that, whoever manages the artist now.
  const manager = sale.galleristUser ?? sale.artistUser.managedBy
  const gallerist = manager?.galleristStatus === 'active' ? manager : null
  const messages: SaleMessage[] = []
  if (sale.artistUser.email) {
    messages.push({
      to: sale.artistUser.email,
      reader: 'artist',
      ...renderSaleStageEmail({
        ...shared,
        to: { name: sale.artistUser.name, reader: 'artist' },
        answerUrl: token ? answerUrl(token) : null,
        pageUrl: `${EMAIL_BRAND.siteUrl}/dashboard/sales/originals/${saleId}`,
        attached: attach.length > 0,
      }),
      ...(attach.length > 0 && { attachments: attach }),
    })
  }
  if (gallerist?.email) {
    messages.push({
      to: gallerist.email,
      reader: 'gallerist',
      ...renderSaleStageEmail({
        ...shared,
        to: { name: gallerist.name, reader: 'gallerist' },
        galleristCents: sale.galleristCents,
        // Her cut off, she has no Sales page (docs/gallerist-cut): her artists instead.
        ...(gallerist.galleristCutEnabled
          ? { pageUrl: `${EMAIL_BRAND.siteUrl}/gallerist/sales` }
          : { pageUrl: `${EMAIL_BRAND.siteUrl}/gallerist`, pageLabel: 'Open your artists' }),
      }),
    })
  }
  return messages
}

/**
 * Sends a stage's emails, and the gallery's alert after an answer. Never throws: a sale never waits
 * for an email, and one that fails is reported.
 */
export async function sendSaleStage(
  saleId: string,
  stage: SaleStage,
  {
    attachments = [],
    artist = true,
  }: {
    /** The certificate and the letter, for the artist's Sold email. */
    attachments?: Attachment[]
    /** False when the artist already had their own email for this (Stripe's payout). */
    artist?: boolean
  } = {},
): Promise<void> {
  try {
    const kinds: SaleMailKind[] =
      stage === 'confirmed' || stage === 'not_available' || stage === 'no_answer'
        ? [stage, 'gallery']
        : [stage]
    for (const kind of kinds) {
      for (const message of await saleStageMessages(saleId, kind, attachments)) {
        if (!artist && message.reader === 'artist') continue
        const { to, subject, html } = message
        const sent = await sendEmail(to, subject, html, message.attachments)
        if (!sent.ok) {
          captureError(new Error(sent.error), {
            flow: 'admin',
            stage: 'sale-stage-email',
            extra: { saleId, kind },
          })
        }
      }
    }
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'sale-stage-email', extra: { saleId, stage } })
  }
}
