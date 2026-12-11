import sanitizeHtml from 'sanitize-html'

import { cleanHref, type StartedFrom } from '@/lib/newsletter/blocks'
import type { ResolvedBlock } from '@/lib/newsletter/issueContent'
import { escapeHtml } from '@/utils/escapeHtml'

import { EMAIL_BRAND } from './brand'
import { emailButton, emailDivider, emailEyebrow, emailHeading, emailParagraph } from './components'
import { renderEmailLayout } from './layout'

/**
 * A newsletter issue as an email (docs/newsletter N5; designs/newsletter-emails.dc.html), and the
 * same words as plain text. Pure: the content comes in already read from the site
 * (lib/newsletter/issueContent). The editor's preview, the test, the send and the issue's public
 * page all come from here, so they can never differ.
 */

const B = EMAIL_BRAND

/** The width between the card's side margins. */
const CONTENT_WIDTH = 548

const absolute = (href: string) => (href.startsWith('/') ? `${B.siteUrl}${href}` : href)

/**
 * One of the site's pictures, resized for an email by the site's own image service, which also
 * gives JPEG to mail apps that can't read WebP (Outlook).
 */
const picture = (url: string, width: 384 | 640 | 1200) => {
  if (!url.startsWith('https://assets.theartroom.gallery/')) return url
  return `${B.siteUrl}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`
}

/** Whole, at the column's width: an email can't crop reliably, and a work is never cropped. */
const image = (url: string, alt: string, width: number, margin: string) =>
  `<img src="${escapeHtml(picture(url, width > 300 ? 1200 : 384))}" width="${width}" alt="${escapeHtml(alt)}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;outline:none;margin:${margin}">`

/** The editor's text: bold, italic and links, nothing else; links are cleaned like a button's. */
const TEXT_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'a'],
  allowedAttributes: { a: ['href'] },
  allowedSchemes: ['http', 'https', 'mailto'],
}

const PARAGRAPH = `margin:0 0 16px;font-family:${B.fontStack};font-size:14px;line-height:1.65;color:${B.bodyText}`

/** Where it is read: in an inbox, or on the issue's own page (public links are never underlined). */
type Reading = 'email' | 'web'

const text = (html: string, reading: Reading) =>
  sanitizeHtml(html, {
    ...TEXT_OPTIONS,
    allowedAttributes: { a: ['href', 'style'], p: ['style'] },
    // Only the two styles set here survive, never one typed into the text.
    transformTags: {
      p: () => ({ tagName: 'p', attribs: { style: PARAGRAPH } }),
      a: (_tag, attribs) => ({
        tagName: 'a',
        attribs: {
          href: absolute(cleanHref(attribs.href)),
          style:
            reading === 'web'
              ? `color:${B.ink};font-weight:bold`
              : `color:${B.ink};text-decoration:underline`,
        },
      }),
    },
  }).replace(/<p style="[^"]*">(\s|<br \/>)*<\/p>/g, '')

const person = (name: string) => `<strong style="color:${B.ink}">${escapeHtml(name)}</strong>`

const worksTable = (works: { title: string; imageUrl: string; href: string }[]) => {
  const share = Math.floor(100 / works.length)
  const width = Math.floor(CONTENT_WIDTH / works.length) - 8
  const cell = (index: number, html: string, valign: string) => {
    const left = index === 0 ? 0 : 4
    const right = index === works.length - 1 ? 0 : 4
    return `<td width="${share}%" style="width:${share}%;padding:0 ${right}px 0 ${left}px;vertical-align:${valign}">${html}</td>`
  }
  const open = (href: string, html: string) =>
    `<a href="${escapeHtml(absolute(href))}" style="color:${B.ink};text-decoration:none">${html}</a>`
  // Two rows, so works of different heights keep their titles on one line.
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr>${works
    .map((w, i) => cell(i, open(w.href, image(w.imageUrl, w.title, width, '0')), 'bottom'))
    .join('')}</tr><tr>${works
    .map((w, i) =>
      cell(
        i,
        `<div style="margin-top:8px;font-family:${B.fontStack};font-size:13px;line-height:1.4;color:${B.ink}">${open(w.href, escapeHtml(w.title))}</div>`,
        'top',
      ),
    )
    .join('')}</tr></table>`
}

const NUMBERS = ['', 'One work', 'Two works', 'Three works']

type Section = { html: string; button?: string; ruled?: boolean }

const section = (
  block: ResolvedBlock,
  eyebrows: { exhibition: string; artist: string },
  reading: Reading,
): Section => {
  switch (block.type) {
    case 'heading':
      return { html: block.text ? emailHeading(escapeHtml(block.text)) : '' }
    case 'text':
      return { html: text(block.html, reading) }
    case 'exhibition': {
      const { title, artist, dates, imageUrl, href } = block.facts
      return {
        ruled: true,
        html:
          emailEyebrow(eyebrows.exhibition) +
          (imageUrl ? image(imageUrl, title, CONTENT_WIDTH, '0 0 20px') : '') +
          emailHeading(escapeHtml(title)) +
          emailParagraph(person(artist) + (dates ? ` · ${escapeHtml(dates)}` : '')),
        button: emailButton('Visit the exhibition', escapeHtml(absolute(href))),
      }
    }
    case 'works':
      return {
        ruled: true,
        html:
          emailEyebrow(`${NUMBERS[block.facts.length]} from the show`) + worksTable(block.facts),
      }
    case 'artist': {
      const { name, line, imageUrl, href } = block.facts
      return {
        ruled: true,
        html:
          emailEyebrow(eyebrows.artist) +
          (imageUrl ? image(imageUrl, name, 160, '0 0 16px') : '') +
          emailHeading(escapeHtml(name)) +
          (line ? emailParagraph(escapeHtml(line)) : ''),
        button: emailButton('Meet the artist', escapeHtml(absolute(href))),
      }
    }
    case 'image':
      return {
        html: block.url
          ? image(block.url, block.caption, CONTENT_WIDTH, block.caption ? '0 0 8px' : '0 0 16px') +
            (block.caption
              ? `<p style="margin:0 0 16px;font-family:${B.fontStack};font-size:13px;line-height:1.5;color:${B.muted}">${escapeHtml(block.caption)}</p>`
              : '')
          : '',
      }
    case 'button': {
      const href = cleanHref(block.href)
      return {
        html:
          block.label && href
            ? emailButton(escapeHtml(block.label), escapeHtml(absolute(href)))
            : '',
      }
    }
    case 'divider':
      return { html: emailDivider() }
  }
}

/**
 * The blocks as the email's body. Text right under an exhibition or an artist goes above that
 * section's button (as drawn); exhibitions, works and artists start after a hairline.
 */
export function renderIssueBody(
  blocks: ResolvedBlock[],
  startedFrom: StartedFrom,
  reading: Reading = 'email',
): string {
  let html = ''
  let newShow = startedFrom === 'exhibition'
  let newArtist = startedFrom === 'artist'
  let pendingButton = ''
  let afterRule = true

  for (const block of blocks) {
    if (block.type !== 'text' && pendingButton) {
      html += pendingButton
      pendingButton = ''
    }
    const {
      html: part,
      button,
      ruled,
    } = section(
      block,
      {
        exhibition: newShow ? 'New exhibition' : 'Exhibition',
        artist: newArtist ? 'New artist' : 'Meet the artist',
      },
      reading,
    )
    if (block.type === 'exhibition') newShow = false
    if (block.type === 'artist') newArtist = false
    if (ruled && !afterRule) html += emailDivider()
    html += part
    if (part) afterRule = block.type === 'divider'
    if (button) pendingButton = button
  }
  html += pendingButton
  if (reading === 'email') return html
  // The issue's page has its subject as the one <h1>, and the site's own letters.
  return html
    .replace(/<(\/?)h1\b/g, '<$1h2')
    .split(`font-family:${B.fontStack}`)
    .join('font-family:inherit')
}

const plain = (html: string) =>
  sanitizeHtml(html.replace(/<(br|\/p)[^>]*>/g, '\n'), {
    allowedTags: [],
    allowedAttributes: {},
    textFilter: (value) => value,
  })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{2,}/g, '\n')
    .trim()

/** The same content for mail apps that show plain text. */
function issueText(blocks: ResolvedBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case 'heading':
          return block.text
        case 'text':
          return plain(block.html)
        case 'exhibition':
          return `${block.facts.title}\n${[block.facts.artist, block.facts.dates].filter(Boolean).join(' · ')}\n${absolute(block.facts.href)}`
        case 'works':
          return block.facts.map((work) => `${work.title}: ${absolute(work.href)}`).join('\n')
        case 'artist':
          return [block.facts.name, block.facts.line, absolute(block.facts.href)]
            .filter(Boolean)
            .join('\n')
        case 'image':
          return block.caption
        case 'button': {
          const href = cleanHref(block.href)
          return block.label && href ? `${block.label}: ${absolute(href)}` : ''
        }
        case 'divider':
          return ''
      }
    })
    .filter(Boolean)
    .join('\n\n')
}

/** A link alone on its line, 44px tall: easy to tap on a phone (owner, 2026-12-11). */
const lineLink = (href: string, label: string) =>
  `<br><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px 12px 0;font-size:14px;line-height:20px;color:${B.ink};text-decoration:underline">${label}</a>`

const WHY = 'You’re receiving this because you subscribed at theartroom.gallery.'

/** The small print of every email to the list: why it's received, and Unsubscribe. */
export const newsletterNote = (unsubscribeUrl: string, browserUrl?: string) =>
  `${WHY}${lineLink(unsubscribeUrl, 'Unsubscribe')}${
    browserUrl ? lineLink(browserUrl, 'View in your browser') : ''
  }`

export const newsletterNoteText = (unsubscribeUrl: string, browserUrl?: string) =>
  `${WHY}\nUnsubscribe: ${unsubscribeUrl}${browserUrl ? `\nView in your browser: ${browserUrl}` : ''}`

export function renderIssueEmail(issue: {
  subject: string
  preheader: string
  blocks: ResolvedBlock[]
  startedFrom: StartedFrom
  unsubscribeUrl: string
  browserUrl: string
}): { subject: string; html: string; text: string } {
  const { subject, preheader, blocks, startedFrom, unsubscribeUrl, browserUrl } = issue
  return {
    subject,
    html: renderEmailLayout({
      preheader,
      bodyHtml: renderIssueBody(blocks, startedFrom),
      noteHtml: newsletterNote(unsubscribeUrl, browserUrl),
      fluid: true,
    }),
    text: `${issueText(blocks)}\n\n--\n${newsletterNoteText(unsubscribeUrl, browserUrl)}\n`,
  }
}
