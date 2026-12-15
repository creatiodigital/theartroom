import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { escapeHtml } from '@/utils/escapeHtml'

import {
  emailButton,
  emailDetailRows,
  emailHeading,
  emailNotice,
  emailParagraph,
} from './components'
import { renderEmailLayout } from './layout'

/**
 * The emails of each stage of an original's sale (docs/unique-sales UQ22): to the artist, a copy to
 * their gallerist, and the gallery's alerts. Pure renderers. Nothing here knows the buyer: no name,
 * no country, no address. The gallerist's cut is written in her copy only, and the artist's answer
 * link in the artist's only. The certificate and the letter travel as attachments, never as an
 * address.
 */

export const SALE_STAGES = [
  'ask',
  'reminder',
  'confirmed',
  'not_available',
  'no_answer',
  'released',
  'sold',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'paid',
] as const
export type SaleStage = (typeof SALE_STAGES)[number]

export type SaleStageEmailArgs = {
  stage: SaleStage
  to: { name: string; reader: 'artist' | 'gallerist' }
  artistName: string
  /** As typed by the artist. */
  title: string
  /** UP-0042 */
  ref: string
  /** What the artist receives. */
  artistCents: number
  /** The gallerist's cut on this sale: written in her copy only. */
  galleristCents?: number | null
  /** ask, reminder: until when the artist can answer. */
  answerBy?: Date | null
  /** ask, reminder: the signed link to answer, the artist's copy only. */
  answerUrl?: string | null
  /** The sale in the artist's studio, or the gallerist's Sales page. */
  pageUrl: string
  /** The button's words, when not "Open the sale" / "Open your sales". */
  pageLabel?: string
  /** The day it's packed and collected, as the artist gave it (a day, kept at midnight UTC). */
  pickupDate?: Date | null
  /** delivered: the end of the buyer's return window. */
  returnsUntil?: Date | null
  /** sold: the packing checklist's items. */
  checklist?: readonly string[]
  /**
   * How it leaves the studio: our courier (the default), the artist's own service, or in person (the
   * buyer collects it, or the artist takes it), with nothing to pack.
   */
  delivery?: 'courier' | 'artist_ships' | 'in_person'
  /** sold: false when the certificate and the letter couldn't be attached: they're on the sale's page. */
  attached?: boolean
}

const ZONE = 'Europe/Madrid'

/** "Wednesday, December 17" in the gallery's time; a day kept at midnight UTC, as it is. */
const day = (date: Date, zone = ZONE) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date)

/** "Wednesday, December 17, 11:00 (Madrid time)". */
const deadline = (date: Date) =>
  `${day(date)}, ${new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)} (Madrid time)`

const pickupDay = (date: Date | null | undefined) => (date ? day(date, 'UTC') : null)

const muted = (html: string) =>
  emailParagraph(`<span style="color:#595959;font-size:13px">${html}</span>`)
const QUESTIONS = muted('Questions? Just reply to this email.')

type Parts = { subject: string; heading: string; body: string }

function artistParts(a: SaleStageEmailArgs): Parts {
  const title = escapeHtml(a.title)
  const piece = `<strong>“${title}”</strong>`
  const earns = formatDisplayPrice(a.artistCents)
  const pickup = pickupDay(a.pickupDate)
  const answer =
    (a.answerUrl ? emailButton('Answer', escapeHtml(a.answerUrl)) : '') +
    muted('The link opens a page with two buttons: Yes, it’s available, and No.')
  switch (a.stage) {
    case 'ask':
      return {
        subject: `A buyer for “${a.title}”: is it still available?`,
        heading: 'A buyer for your original',
        body:
          emailParagraph(`A buyer wants ${piece}. Is it still available?`) +
          emailDetailRows([
            { label: 'You receive', value: `<strong>${earns}</strong>` },
            { label: 'Answer by', value: a.answerBy ? deadline(a.answerBy) : '' },
          ]) +
          answer +
          emailParagraph(
            'If it’s available, you’ll give the day it can be packed and collected. Without an answer by then, the sale is canceled and the piece is marked unavailable.',
          ),
      }
    case 'reminder':
      return {
        subject: `Reminder: is “${a.title}” still available?`,
        heading: 'Is it still available?',
        body:
          emailParagraph(
            `A buyer is waiting for ${piece}. Please answer by ${a.answerBy ? deadline(a.answerBy) : 'the deadline'}.`,
          ) +
          emailDetailRows([{ label: 'You receive', value: `<strong>${earns}</strong>` }]) +
          answer,
      }
    case 'confirmed':
      return {
        subject: `Thank you: “${a.title}” is reserved for its buyer`,
        heading: 'Reserved for its buyer',
        body:
          emailParagraph(`Thank you. ${piece} is reserved, and the buyer has the offer.`) +
          emailParagraph(
            `Keep it ready${pickup ? ` for <strong>${pickup}</strong>` : ''}. We’ll write as soon as it’s paid, with everything you need to pack it.`,
          ),
      }
    case 'not_available':
      return {
        subject: `“${a.title}” is marked unavailable`,
        heading: 'Marked unavailable',
        body:
          emailParagraph(
            `Thank you for telling us. ${piece} is now marked unavailable, and the buyer won’t get an offer.`,
          ) +
          emailParagraph(
            'When it’s available again, switch it back on in the artwork’s <strong>Sell as unique piece</strong> section.',
          ),
      }
    case 'no_answer':
      return {
        subject: `We canceled the sale of “${a.title}”`,
        heading: 'The sale was canceled',
        body:
          emailParagraph(
            `We didn’t get an answer about ${piece} in time, so the sale was canceled and the piece is marked unavailable.`,
          ) +
          emailParagraph(
            'When it’s available, switch it back on in the artwork’s <strong>Sell as unique piece</strong> section.',
          ),
      }
    case 'released':
      return {
        subject: `The sale of “${a.title}” didn’t go ahead`,
        heading: 'The sale didn’t go ahead',
        body: emailParagraph(
          `The sale of ${piece} didn’t go ahead. The piece is on sale again; nothing to do on your side.`,
        ),
      }
    case 'sold': {
      const parcel = a.delivery !== 'in_person'
      const documents =
        a.attached === false
          ? '<strong>On the sale’s page:</strong> the certificate of authenticity and the thank-you letter.'
          : '<strong>Attached:</strong> the certificate of authenticity and the thank-you letter.'
      return {
        subject: parcel ? `“${a.title}” is sold: time to pack it` : `“${a.title}” is sold`,
        heading: 'Sold',
        body:
          emailParagraph(`${piece} is sold and paid for.`) +
          emailDetailRows([
            { label: 'You receive', value: `<strong>${earns}</strong>` },
            ...(parcel
              ? [{ label: 'Packed and ready on', value: pickup ?? 'the day you gave' }]
              : []),
          ]) +
          (parcel
            ? emailParagraph(
                `${documents} Print both, sign the certificate, and put both in the parcel.`,
              ) +
              emailParagraph(
                'Then, on the sale’s page, photograph the work and the packed parcel, and tick:',
              ) +
              emailNotice(
                'info',
                (a.checklist ?? []).map((item) => `☐ ${escapeHtml(item)}`).join('<br>'),
              ) +
              emailParagraph('Pack it the way the list says: our insurer covers it only then.')
            : emailParagraph(
                `${documents} Print both, sign the certificate, and hand both over with the work, as agreed.`,
              )),
      }
    }
    case 'ready_for_pickup':
      if (a.delivery === 'in_person') {
        return {
          subject: `“${a.title}” is ready to hand over`,
          heading: 'Ready to hand over',
          body: emailParagraph(
            `Everything is ready for the handover of ${piece}${pickup ? ` on <strong>${pickup}</strong>` : ''}. Hand it over as agreed with us, with the certificate and the letter.`,
          ),
        }
      }
      if (a.delivery === 'artist_ships') {
        return {
          subject: `“${a.title}” is ready to ship`,
          heading: 'Ready to ship',
          body: emailParagraph(
            `We checked the packing of ${piece}. Ship it with your service, as agreed with us, and send us its tracking number.`,
          ),
        }
      }
      return {
        subject: `“${a.title}”: the courier comes${pickup ? ` on ${pickup}` : ''}`,
        heading: 'Ready for pickup',
        body: emailParagraph(
          `We checked the packing of ${piece}. The courier collects it${pickup ? ` on <strong>${pickup}</strong>` : ''} from your pickup address. Please be there, and ask for the courier’s receipt.`,
        ),
      }
    case 'shipped':
      return {
        subject: `“${a.title}” is on its way`,
        heading: 'On its way',
        body: emailParagraph(
          a.delivery === 'courier' || a.delivery === undefined
            ? `${piece} is with the courier and on its way to its buyer.`
            : `${piece} is on its way to its buyer.`,
        ),
      }
    case 'delivered':
      return {
        subject: `“${a.title}” was delivered`,
        heading: 'Delivered',
        body:
          emailParagraph(`${piece} reached its buyer.`) +
          emailParagraph(
            `The buyer can return it until <strong>${a.returnsUntil ? day(a.returnsUntil) : 'the end of the return window'}</strong>. After that we pay you, against your invoice for ${earns}: upload it on the sale’s page.`,
          ),
      }
    case 'paid':
      return {
        subject: `You’ve been paid for “${a.title}”`,
        heading: 'Paid',
        body: emailParagraph(`We paid you <strong>${earns}</strong> for ${piece}. Thank you.`),
      }
  }
}

/** Her copy: the artist's name, her cut where there's money, and the studio instead of the link. */
function galleristParts(a: SaleStageEmailArgs): Parts {
  const artist = escapeHtml(a.artistName)
  const piece = `<strong>“${escapeHtml(a.title)}”</strong> by ${artist}`
  const cut =
    a.galleristCents != null
      ? emailDetailRows([
          { label: 'Your cut', value: `<strong>${formatDisplayPrice(a.galleristCents)}</strong>` },
        ])
      : ''
  const pickup = pickupDay(a.pickupDate)
  const lines: Record<SaleStage, [string, string]> = {
    ask: [
      `A buyer for “${a.title}” by ${a.artistName}`,
      `A buyer wants ${piece}. We asked ${artist} to confirm by ${a.answerBy ? deadline(a.answerBy) : 'the deadline'}. If they need a hand, you can answer for them from their studio.`,
    ],
    reminder: [
      `Reminder: “${a.title}” by ${a.artistName}`,
      `${artist} hasn’t answered about ${piece} yet. The deadline is ${a.answerBy ? deadline(a.answerBy) : 'near'}.`,
    ],
    confirmed: [
      `${a.artistName} confirmed “${a.title}”`,
      `${artist} confirmed ${piece} is available.`,
    ],
    not_available: [
      `“${a.title}” by ${a.artistName} is unavailable`,
      `${artist} said ${piece} is not available. The sale is canceled.`,
    ],
    no_answer: [
      `The sale of “${a.title}” by ${a.artistName} was canceled`,
      `${artist} didn’t answer about ${piece} in time, so the sale was canceled.`,
    ],
    released: [
      `The sale of “${a.title}” by ${a.artistName} didn’t go ahead`,
      `The sale of ${piece} didn’t go ahead.`,
    ],
    sold: [
      `“${a.title}” by ${a.artistName} is sold`,
      a.delivery === 'in_person'
        ? `${piece} is sold and paid for. ${artist} hands it over as agreed.`
        : `${piece} is sold and paid for. ${artist} packs it${pickup ? ` by ${pickup}` : ''}.`,
    ],
    ready_for_pickup:
      a.delivery === 'in_person'
        ? [
            `“${a.title}” by ${a.artistName} is ready to hand over`,
            `${piece} is ready for its handover${pickup ? ` on ${pickup}` : ''}.`,
          ]
        : [
            `“${a.title}” by ${a.artistName} is ready for pickup`,
            a.delivery === 'artist_ships'
              ? `The packing of ${piece} is checked. ${artist} ships it with their own service.`
              : `The packing of ${piece} is checked. The courier collects it${pickup ? ` on ${pickup}` : ''}.`,
          ],
    shipped: [
      `“${a.title}” by ${a.artistName} is on its way`,
      a.delivery === 'artist_ships'
        ? `${piece} is on its way to its buyer.`
        : `${piece} is with the courier.`,
    ],
    delivered: [
      `“${a.title}” by ${a.artistName} was delivered`,
      `${piece} reached its buyer. The return window ends on ${a.returnsUntil ? day(a.returnsUntil) : 'its last day'}.`,
    ],
    paid: [`${a.artistName} was paid for “${a.title}”`, `We paid ${artist} for ${piece}.`],
  }
  const [subject, text] = lines[a.stage]
  const withCut = a.stage === 'sold' || a.stage === 'paid'
  return {
    subject,
    heading: subject,
    body: emailParagraph(text) + (withCut ? cut : ''),
  }
}

export function renderSaleStageEmail(args: SaleStageEmailArgs): { subject: string; html: string } {
  const { subject, heading, body } =
    args.to.reader === 'artist' ? artistParts(args) : galleristParts(args)
  const open = emailButton(
    args.pageLabel ?? (args.to.reader === 'artist' ? 'Open the sale' : 'Open your sales'),
    escapeHtml(args.pageUrl),
  )
  const html =
    emailHeading(escapeHtml(heading)) +
    emailParagraph(`Hi ${escapeHtml(args.to.name)},`) +
    body +
    (args.stage === 'ask' || args.stage === 'reminder' ? '' : open) +
    muted(`Sale ${escapeHtml(args.ref)}.`) +
    QUESTIONS
  return { subject, html: renderEmailLayout({ preheader: subject, bodyHtml: html }) }
}

/** To the gallery, when the artist answers or doesn't. */
export function renderSaleAlertEmail(args: {
  answer: 'available' | 'not_available' | 'no_answer'
  artistName: string
  title: string
  ref: string
  recordUrl: string
}): { subject: string; html: string } {
  const piece = `“${args.title}”`
  const subject = {
    available: `${args.ref}: ${args.artistName} confirmed ${piece}. Send the offer`,
    not_available: `${args.ref}: ${args.artistName} says ${piece} is not available`,
    no_answer: `${args.ref}: no answer from ${args.artistName}, the sale was canceled`,
  }[args.answer]
  const text = {
    available: 'The offer’s 5 days start now: send it to the buyer from the sale’s record.',
    not_available: 'The sale is canceled and the piece is marked unavailable. Tell the buyer.',
    no_answer:
      'The deadline passed without an answer: the sale is canceled and the piece is marked unavailable. Tell the buyer.',
  }[args.answer]
  const html =
    emailHeading(escapeHtml(subject)) +
    emailParagraph(
      `<strong>${escapeHtml(piece)}</strong> by ${escapeHtml(args.artistName)}. ${text}`,
    ) +
    emailButton('Open the sale', escapeHtml(args.recordUrl))
  return { subject, html: renderEmailLayout({ preheader: subject, bodyHtml: html }) }
}
