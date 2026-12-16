import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { originalsSplit } from '@/lib/uniqueSales/originalsPricing'
import { escapeHtml } from '@/utils/escapeHtml'

import {
  emailButton,
  emailDetailRows,
  emailHeading,
  emailNotice,
  emailParagraph,
} from './components'
import { renderEmailLayout } from './layout'
import { sendEmail } from './sendEmail'

/**
 * The Art Room's answer about an original (docs/unique-sales UQ5), to the artist and to their
 * gallerist: sent back with a note, or approved. Pure renderers. Neither ever names the gallerist's
 * cut (the artist must not learn it) nor the address the piece ships from (the gallerist's neither).
 */
type ReviewEmailArgs = {
  to: { name: string; reader: 'artist' | 'gallerist' }
  artistName: string
  /** As typed by the artist. */
  title: string
  /** The artist's own editor; a gallerist opens it from her artists. */
  artworkUrl: string
}

const openIt = ({ to, artistName, artworkUrl }: ReviewEmailArgs) =>
  emailButton(
    to.reader === 'artist' ? 'Open the artwork' : 'Open your artists',
    escapeHtml(artworkUrl),
  ) +
  (to.reader === 'gallerist'
    ? emailParagraph(`To open the artwork, view the studio as ${escapeHtml(artistName)}.`)
    : '')

const QUESTIONS = emailParagraph(
  '<span style="color:#595959;font-size:13px">Questions? Just reply to this email.</span>',
)

/** “Salt Garden”, or “Salt Garden” by Ana Ferreira for her gallerist. */
const pieceHtml = ({ to, artistName, title }: ReviewEmailArgs) =>
  `<strong>“${escapeHtml(title)}”</strong>${to.reader === 'artist' ? '' : ` by ${escapeHtml(artistName)}`}`

export function renderOriginalSentBackEmail(args: ReviewEmailArgs & { note: string }): {
  subject: string
  html: string
} {
  const subject = `A change before “${args.title}” goes on sale`
  const body =
    emailHeading('A change before it goes on sale') +
    emailParagraph(`Hi ${escapeHtml(args.to.name)},`) +
    emailParagraph(
      `The Art Room looked at the original ${pieceHtml(args)} and asks for a change before it goes on sale:`,
    ) +
    emailNotice('info', escapeHtml(args.note).replace(/\n/g, '<br>')) +
    emailParagraph(
      'The note is also in the artwork’s <strong>Sell as unique piece</strong> section. When the change is made, press <strong>Send for approval</strong> again.',
    ) +
    openIt(args) +
    QUESTIONS
  return { subject, html: renderEmailLayout({ preheader: subject, bodyHtml: body }) }
}

export function renderOriginalApprovedEmail(
  args: ReviewEmailArgs & { priceCents: number; commissionPct: number },
): { subject: string; html: string } {
  const { commissionCents, artistCents } = originalsSplit(args.priceCents, args.commissionPct)
  const subject = `“${args.title}” is approved and on sale`
  const body =
    emailHeading('Approved and on sale') +
    emailParagraph(`Hi ${escapeHtml(args.to.name)},`) +
    emailParagraph(`The Art Room approved the original ${pieceHtml(args)}. It’s now on sale.`) +
    emailDetailRows([
      { label: 'Buyers pay', value: formatDisplayPrice(args.priceCents) },
      {
        label: `Gallery commission, ${formatCutPct(args.commissionPct)}`,
        value: `− ${formatDisplayPrice(commissionCents)}`,
      },
      {
        label: args.to.reader === 'artist' ? 'You earn' : `${escapeHtml(args.artistName)} earns`,
        value: `<strong>${formatDisplayPrice(artistCents)}</strong>`,
      },
    ]) +
    emailParagraph(
      'From now on only The Art Room can change its price or take it off sale. If it sells anywhere else, tell us at once.',
    ) +
    openIt(args) +
    QUESTIONS
  return { subject, html: renderEmailLayout({ preheader: subject, bodyHtml: body }) }
}

export const sendOriginalSentBackEmail = (
  to: string,
  args: Parameters<typeof renderOriginalSentBackEmail>[0],
) => {
  const { subject, html } = renderOriginalSentBackEmail(args)
  return sendEmail(to, subject, html)
}

export const sendOriginalApprovedEmail = (
  to: string,
  args: Parameters<typeof renderOriginalApprovedEmail>[0],
) => {
  const { subject, html } = renderOriginalApprovedEmail(args)
  return sendEmail(to, subject, html)
}
