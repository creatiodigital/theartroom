import { expect, test } from '@playwright/test'

import {
  renderSaleAlertEmail,
  renderSaleStageEmail,
  SALE_STAGES,
  type SaleStageEmailArgs,
} from '@/lib/emails/originalSale'

/**
 * The emails of each stage of an original's sale (docs/unique-sales UQ22), Node only: the artist's,
 * their gallerist's copy, and the gallery's alerts. What each one may say, and never says.
 */

const CUT = 4_321_00
const base = (reader: 'artist' | 'gallerist'): Omit<SaleStageEmailArgs, 'stage'> => ({
  to: { name: reader === 'artist' ? 'Ana' : 'Lucía', reader },
  artistName: 'Ana Ferreira',
  title: 'Salt <Garden>',
  ref: 'UP-0042',
  artistCents: 1_260_00,
  galleristCents: reader === 'gallerist' ? CUT : null,
  answerBy: new Date('2026-12-17T10:00:00Z'),
  answerUrl: 'https://theartroom.gallery/original-sale/answer/abc',
  pageUrl: 'https://theartroom.gallery/dashboard/sales/originals/1',
  pickupDate: new Date('2026-12-22T00:00:00Z'),
  returnsUntil: new Date('2027-01-12T00:00:00Z'),
  checklist: ['A protector on each of the four corners'],
})

test('each stage, to the artist: the piece, never a gallerist’s cut, never a file address', () => {
  for (const stage of SALE_STAGES) {
    // Even when a cut is passed by mistake.
    const { subject, html } = renderSaleStageEmail({
      ...base('artist'),
      galleristCents: CUT,
      stage,
    })
    expect(subject, stage).toContain('Salt <Garden>')
    expect(html, stage).toContain('Salt &lt;Garden&gt;')
    expect(html, stage).not.toContain('<Garden>')
    expect(html, stage).not.toContain('4,321')
    expect(html, stage).not.toMatch(/cut/i)
    expect(html, stage).not.toMatch(/r2\.dev|r2\.cloudflarestorage|\.pdf/)
  }
})

test('the ask and its reminder: the deadline, and the answer link for the artist only', () => {
  for (const stage of ['ask', 'reminder'] as const) {
    const artist = renderSaleStageEmail({ ...base('artist'), stage }).html
    expect(artist).toContain('https://theartroom.gallery/original-sale/answer/abc')
    expect(artist).toContain('Thursday, December 17, 11:00 (Madrid time)')
    expect(artist).toContain('€1,260')
    const gallerist = renderSaleStageEmail({ ...base('gallerist'), stage }).html
    expect(gallerist).not.toContain('/original-sale/answer/')
    expect(gallerist).toContain('Ana Ferreira')
    expect(gallerist).toContain('Thursday, December 17, 11:00 (Madrid time)')
  }
})

test('sold: pack by the day given, the checklist, and the gallerist sees her cut', () => {
  const artist = renderSaleStageEmail({ ...base('artist'), stage: 'sold' }).html
  expect(artist).toContain('Tuesday, December 22')
  expect(artist).toContain('A protector on each of the four corners')
  expect(artist).toMatch(/certificate/i)
  const gallerist = renderSaleStageEmail({ ...base('gallerist'), stage: 'sold' }).html
  expect(gallerist).toContain('€4,321')
  expect(gallerist).toContain('Ana Ferreira')
})

test('delivered says when the return window ends; paid says what they receive', () => {
  expect(renderSaleStageEmail({ ...base('artist'), stage: 'delivered' }).html).toContain(
    'Tuesday, January 12',
  )
  expect(renderSaleStageEmail({ ...base('artist'), stage: 'paid' }).html).toContain('€1,260')
})

test('ready and on its way, as it leaves: our courier, the artist’s own service, or in person', () => {
  const email = (
    reader: 'artist' | 'gallerist',
    stage: 'ready_for_pickup' | 'shipped',
    delivery?: SaleStageEmailArgs['delivery'],
  ) => renderSaleStageEmail({ ...base(reader), stage, delivery })
  // Our courier, the default.
  expect(email('artist', 'ready_for_pickup').subject).toContain('the courier comes on Tuesday')
  expect(email('artist', 'ready_for_pickup', 'courier').html).toContain('courier’s receipt')
  expect(email('artist', 'shipped', 'courier').html).toContain('with the courier')
  // Their own service: they ship it.
  const ships = email('artist', 'ready_for_pickup', 'artist_ships')
  expect(ships.subject).toContain('ready to ship')
  expect(ships.html).toContain('send us its tracking number')
  expect(ships.html).not.toContain('courier')
  expect(email('artist', 'shipped', 'artist_ships').html).not.toContain('courier')
  expect(email('gallerist', 'ready_for_pickup', 'artist_ships').html).toContain(
    'ships it with their own service',
  )
  // In person: handed over, nothing collected.
  const handed = email('artist', 'ready_for_pickup', 'in_person')
  expect(handed.subject).toContain('ready to hand over')
  expect(handed.html).toContain('Hand it over')
  expect(handed.html).not.toContain('courier')
  expect(email('gallerist', 'ready_for_pickup', 'in_person').html).toContain('handover')
})

test('the gallery’s alerts: confirmed, not available, no answer', () => {
  const args = {
    artistName: 'Ana Ferreira',
    title: 'Salt <Garden>',
    ref: 'UP-0042',
    recordUrl: 'https://theartroom.gallery/admin/unique-pieces/sales/1',
  }
  expect(renderSaleAlertEmail({ ...args, answer: 'available' }).subject).toBe(
    'UP-0042: Ana Ferreira confirmed “Salt <Garden>”. Send the offer',
  )
  expect(renderSaleAlertEmail({ ...args, answer: 'not_available' }).subject).toContain(
    'not available',
  )
  const noAnswer = renderSaleAlertEmail({ ...args, answer: 'no_answer' })
  expect(noAnswer.subject).toContain('no answer')
  expect(noAnswer.html).toContain('Salt &lt;Garden&gt;')
  expect(noAnswer.html).toContain(args.recordUrl)
})
