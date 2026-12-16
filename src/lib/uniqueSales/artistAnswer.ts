import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'

import { readAnswerToken } from './artistAnswerLink'
import { addDays, OFFER_DAYS } from './sale'
import { saleEvent, SYSTEM, type Signer } from './saleEvents'
import { endOfDay, parseDay } from './saleInput'
import { sendSaleStage } from './saleMail'

/**
 * The artist's answer (docs/unique-sales UQ18): every sale starts at Artist confirms, the piece
 * Reserved, until the artist says Yes, it's available (with the day it will be packed) or No. From the
 * page their email opens (a signed link, no sign-in) or their studio. One reminder after 24 hours; no
 * answer in 48 releases the sale. Server only, and no sign-in code: the hourly job and the tests run it.
 */

export const ARTIST_ANSWER_HOURS = 48
export const REMINDER_AFTER_HOURS = 24
const HOUR = 3_600_000

export type ArtistAnswer = 'available' | 'not_available'
export const isArtistAnswer = (value: unknown): value is ArtistAnswer =>
  value === 'available' || value === 'not_available'

/** Why an answer can't be given any more, as the page says it. */
export type Closed = 'answered' | 'replaced' | 'expired' | 'gone'

export type AnswerResult =
  | { ok: true }
  | { ok: false; status: 400 | 404 | 409; error: string; closed?: Closed }

const CLOSED_TITLE: Record<Closed, string> = {
  answered: 'Thank you',
  replaced: 'There’s a newer email',
  expired: 'The time to answer has passed',
  gone: 'Nothing to answer',
}

export const CLOSED_TEXT: Record<Closed, string> = {
  answered: 'You already answered. Thank you.',
  replaced: 'There’s a newer email about this sale: answer from the link in it.',
  expired: 'The time to answer has passed. We’ll write to you if the buyer still wants it.',
  gone: 'This sale isn’t waiting for your answer any more.',
}

/** When the first ask, or a new one, is due: what the sale stores, and its deadline. */
export const askAt = (now: Date) => ({
  artistAskedAt: now,
  artistAnswerBy: new Date(now.getTime() + ARTIST_ANSWER_HOURS * HOUR),
  artistRemindedAt: null,
})

/** "Thursday, December 17, 11:00 (Madrid time)". */
export const deadlineText = (date: Date) =>
  `${new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)} (Madrid time)`

/** A day kept at midnight UTC, as typed: "Friday, December 18". */
const dayText = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date)

type AskedSale = {
  status: string
  artistAskedAt: Date | null
  artistAnswerBy: Date | null
  artistAnswer: string | null
}

/** Null while this ask can still be answered. */
export function closedFor(sale: AskedSale, askedAt: Date, now: Date): Closed | null {
  const sameAsk = sale.artistAskedAt?.getTime() === askedAt.getTime()
  if (sale.status !== 'awaiting_artist') {
    if (!sameAsk) return 'gone'
    if (sale.artistAnswer === 'available' || sale.artistAnswer === 'not_available') {
      return 'answered'
    }
    return sale.artistAnswer === 'no_answer' ? 'expired' : 'gone'
  }
  if (!sameAsk) return 'replaced'
  if (!sale.artistAnswerBy || sale.artistAnswerBy <= now) return 'expired'
  return null
}

// ── The page ──────────────────────────────────────────────────────────────

export type AnswerPage =
  | {
      state: 'open'
      ref: string
      title: string
      year: string | null
      artistCents: number
      answerBy: string
      /** The first day it may be picked up: tomorrow, in Madrid. */
      firstDay: string
    }
  | { state: 'closed'; title: string; text: string }
  | { state: 'unknown' }

/** What the email's page shows: never the address, the buyer or a gallerist's cut. */
export async function readAnswerPage(token: string, now = new Date()): Promise<AnswerPage> {
  const secret = feedbackSecret()
  const read = secret ? readAnswerToken(token, secret) : null
  if (!read) return { state: 'unknown' }
  const sale = await prisma.uniqueSale.findUnique({
    where: { id: read.saleId },
    select: {
      ref: true,
      piece: true,
      artistCents: true,
      status: true,
      artistAskedAt: true,
      artistAnswerBy: true,
      artistAnswer: true,
    },
  })
  if (!sale) return { state: 'unknown' }
  const closed = closedFor(sale, new Date(read.askedAt), now)
  if (closed) return { state: 'closed', title: CLOSED_TITLE[closed], text: CLOSED_TEXT[closed] }
  const piece = sale.piece as { title?: string; year?: string | null }
  return {
    state: 'open',
    ref: sale.ref,
    title: piece.title ?? '',
    year: piece.year ?? null,
    artistCents: sale.artistCents,
    answerBy: deadlineText(sale.artistAnswerBy as Date),
    firstDay: madridDate(addDays(now, 1)),
  }
}

// ── The answer ────────────────────────────────────────────────────────────

/** From the email's page: the link says which sale and which ask. */
export async function answerByLink(
  token: unknown,
  input: { answer: unknown; pickupDate?: unknown },
  now = new Date(),
): Promise<AnswerResult> {
  const secret = feedbackSecret()
  const read = typeof token === 'string' && secret ? readAnswerToken(token, secret) : null
  if (!read) return { ok: false, status: 404, error: 'This link isn’t right.' }
  return answerSale(
    read.saleId,
    new Date(read.askedAt),
    input,
    { actor: 'artist', actorName: null },
    now,
  )
}

/**
 * Yes moves it to Awaiting payment: the offer's 5 days start now. No releases it and sets the piece
 * Unavailable, for the artist to set back. Once per ask, before its deadline. `signer` names who
 * answered in the timeline: the artist from their email, or whoever answered in the studio.
 */
export async function answerSale(
  saleId: string,
  askedAt: Date,
  input: { answer: unknown; pickupDate?: unknown },
  signer: Signer,
  now = new Date(),
): Promise<AnswerResult> {
  const { answer } = input
  if (!isArtistAnswer(answer)) return { ok: false, status: 400, error: 'Choose an answer.' }
  const day = answer === 'available' ? parseDay(input.pickupDate) : null
  if (answer === 'available' && (!day || day <= madridDate(now))) {
    return {
      ok: false,
      status: 400,
      error: 'Choose the day it will be packed and ready for pickup, from tomorrow on.',
    }
  }

  const sale = await prisma.uniqueSale.findUnique({
    where: { id: saleId },
    select: {
      artworkId: true,
      artistUserId: true,
      piece: true,
      status: true,
      artistAskedAt: true,
      artistAnswerBy: true,
      artistAnswer: true,
    },
  })
  if (!sale) return { ok: false, status: 404, error: 'This sale isn’t there any more.' }
  const closed = closedFor(sale, askedAt, now)
  if (closed) return { ok: false, status: 409, error: CLOSED_TEXT[closed], closed }

  // From the email's link: signed with the artist's name, as the sale knows it.
  const artistName = (sale.piece as { artistName?: string }).artistName ?? null
  const by: Signer = signer.actorName
    ? signer
    : { actor: `artist:${sale.artistUserId}`, actorName: artistName }
  const who = signer.actor === 'artist' ? 'The artist' : (signer.actorName ?? 'Someone')
  const stillAsked = {
    id: saleId,
    status: 'awaiting_artist',
    artistAskedAt: askedAt,
    artistAnswerBy: { gt: now },
  }
  const done = await prisma.$transaction(async (tx) => {
    if (answer === 'available') {
      const pickupDate = new Date(`${day}T00:00:00Z`)
      const offerValidUntil = endOfDay(madridDate(addDays(now, OFFER_DAYS)))
      const { count } = await tx.uniqueSale.updateMany({
        where: stillAsked,
        data: {
          status: 'awaiting_payment',
          artistAnswer: 'available',
          artistAnsweredAt: now,
          pickupDate,
          offerValidUntil,
        },
      })
      if (count === 0) return false
      await tx.uniqueSaleEvent.create({
        data: {
          saleId,
          ...saleEvent(
            by,
            'status',
            `${who} said it’s available, packed and ready for pickup on ${dayText(pickupDate)}. The offer can go to the buyer: its 5 days start now.`,
            { from: 'awaiting_artist', to: 'awaiting_payment' },
          ),
        },
      })
      return true
    }
    const { count } = await tx.uniqueSale.updateMany({
      where: stillAsked,
      data: { status: 'released', artistAnswer: 'not_available', artistAnsweredAt: now },
    })
    if (count === 0) return false
    await setUnavailable(tx, sale.artworkId)
    await tx.uniqueSaleEvent.create({
      data: {
        saleId,
        ...saleEvent(
          by,
          'status',
          `${who} said it’s not available. The sale is released, and the piece is Unavailable.`,
          { from: 'awaiting_artist', to: 'released' },
        ),
      },
    })
    return true
  })
  if (!done) {
    return { ok: false, status: 409, error: CLOSED_TEXT.gone, closed: 'gone' }
  }
  await sendSaleStage(saleId, answer === 'available' ? 'confirmed' : 'not_available')
  return { ok: true }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

/** Reserved by this sale: Unavailable now, until the artist sets it back. */
const setUnavailable = (tx: Tx, artworkId: string) =>
  tx.artwork.updateMany({
    where: { id: artworkId, originalStatus: 'reserved' },
    data: { originalStatus: 'unavailable', editVersion: { increment: 1 } },
  })

// ── Asking again ──────────────────────────────────────────────────────────

/** A new ask: new links (the earlier ones stop working), a new deadline, one more reminder. */
export async function askAgain(
  saleId: string,
  signer: Signer,
  now = new Date(),
): Promise<AnswerResult> {
  const ask = askAt(now)
  const { count } = await prisma.uniqueSale.updateMany({
    where: { id: saleId, status: 'awaiting_artist' },
    data: ask,
  })
  if (count === 0) {
    return { ok: false, status: 409, error: 'This sale isn’t waiting for the artist.' }
  }
  await prisma.uniqueSaleEvent.create({
    data: {
      saleId,
      ...saleEvent(
        signer,
        'status',
        `The artist was asked again to confirm, by ${deadlineText(ask.artistAnswerBy)}.`,
      ),
    },
  })
  await sendSaleStage(saleId, 'ask')
  return { ok: true }
}

// ── The hourly job ────────────────────────────────────────────────────────

/**
 * One reminder 24 hours after asking; at the deadline with no answer, the sale is released, the piece
 * set to Unavailable, and the gallery told. Never throws: one that fails is reported and tried again
 * the next hour.
 */
export async function followUpArtistAsks(now = new Date()): Promise<void> {
  const report = (error: unknown, sale?: string) =>
    captureError(error, { flow: 'admin', stage: 'sale-artist-follow-up', extra: { sale } })
  try {
    const toRemind = await prisma.uniqueSale.findMany({
      where: {
        status: 'awaiting_artist',
        artistRemindedAt: null,
        artistAskedAt: { lte: new Date(now.getTime() - REMINDER_AFTER_HOURS * HOUR) },
        artistAnswerBy: { gt: now },
      },
      select: { id: true, ref: true, artistAskedAt: true },
    })
    for (const sale of toRemind) {
      try {
        const { count } = await prisma.uniqueSale.updateMany({
          where: { id: sale.id, artistRemindedAt: null, artistAskedAt: sale.artistAskedAt },
          data: { artistRemindedAt: now },
        })
        if (count === 0) continue
        await prisma.uniqueSaleEvent.create({
          data: { saleId: sale.id, ...saleEvent(SYSTEM, 'note', 'The artist was reminded.') },
        })
        await sendSaleStage(sale.id, 'reminder')
      } catch (error) {
        report(error, sale.ref)
      }
    }

    const ended = await prisma.uniqueSale.findMany({
      where: { status: 'awaiting_artist', artistAnswerBy: { lte: now } },
      select: { id: true, ref: true, artworkId: true, artistAnswerBy: true },
    })
    for (const sale of ended) {
      try {
        const done = await prisma.$transaction(async (tx) => {
          const { count } = await tx.uniqueSale.updateMany({
            where: { id: sale.id, status: 'awaiting_artist', artistAnswerBy: { lte: now } },
            data: { status: 'released', artistAnswer: 'no_answer' },
          })
          if (count === 0) return false
          await setUnavailable(tx, sale.artworkId)
          await tx.uniqueSaleEvent.create({
            data: {
              saleId: sale.id,
              ...saleEvent(
                SYSTEM,
                'status',
                `The artist didn’t answer by ${deadlineText(sale.artistAnswerBy as Date)}. The sale is released, and the piece is Unavailable.`,
                { from: 'awaiting_artist', to: 'released' },
              ),
            },
          })
          return true
        })
        if (done) await sendSaleStage(sale.id, 'no_answer')
      } catch (error) {
        report(error, sale.ref)
      }
    }
  } catch (error) {
    report(error)
  }
}
