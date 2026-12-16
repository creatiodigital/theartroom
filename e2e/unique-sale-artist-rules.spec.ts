import { expect, test } from '@playwright/test'

import { readAnswerToken, signAnswerToken } from '@/lib/uniqueSales/artistAnswerLink'
import {
  PACKING_PHOTO_STEPS,
  packingChecklist,
  packingMissing,
} from '@/lib/uniqueSales/packingChecklist'
import { PACKING_TYPES } from '@/lib/uniqueSales/piece'

/**
 * The artist's side of a sale (docs/unique-sales UQ18, UQ19), Node only: no server, no database,
 * no mail. The links in the "is it still available?" email, and the packing checklist. The routes'
 * own checks are in unique-sale-artist.spec.ts.
 */

const SECRET = 'unique-sale-artist-rules-secret'
const SALE = '6b0d3a52-6a8e-4c1e-9a55-0f4a2b7e9c11'
const ASKED = new Date('2026-12-15T10:00:00.000Z')

test.describe('the answer link', () => {
  test('names the sale and the moment it was asked, signed by the server', () => {
    const token = signAnswerToken(SALE, ASKED, SECRET)
    expect(readAnswerToken(token, SECRET)).toEqual({ saleId: SALE, askedAt: ASKED.getTime() })
    // Readable in a URL as it is.
    expect(encodeURIComponent(token)).toBe(token)
  })

  test('refuses an altered sale or moment, another secret, and anything malformed', () => {
    const token = signAnswerToken(SALE, ASKED, SECRET)
    const [, asked, signature] = token.split('.')
    const otherSale = '0f4a2b7e-6a8e-4c1e-9a55-6b0d3a529c11'
    for (const bad of [
      `${otherSale}.${asked}.${signature}`,
      `${SALE}.${Number(asked) + 1}.${signature}`,
      signAnswerToken(SALE, ASKED, 'another secret'),
      `${token}x`,
      token.slice(0, -1),
      `${SALE}.${asked}`,
      '',
      'x'.repeat(500),
      null,
      42,
      { token },
    ]) {
      expect(readAnswerToken(bad, SECRET), String(bad)).toBeNull()
    }
  })
})

test.describe('the packing checklist', () => {
  test('every packing type has its own steps, and every list ends the same way', () => {
    for (const { id } of PACKING_TYPES) {
      const items = packingChecklist({ packingType: id, approvedPacking: false })
      expect(items.length, id).toBeGreaterThan(3)
      expect(new Set(items.map((item) => item.id)).size, id).toBe(items.length)
      expect(items.slice(-2).map((item) => item.id)).toEqual(['no_branding', 'documents_inside'])
      expect(items.map((item) => item.id)).not.toContain('as_approved')
    }
    const ids = (packingType: (typeof PACKING_TYPES)[number]['id']) =>
      packingChecklist({ packingType, approvedPacking: false }).map((item) => item.id)
    expect(ids('framed_glazed')).toContain('glass_taped')
    expect(ids('unframed_canvas')).not.toContain('glass_taped')
    expect(ids('sculpture')).toContain('nothing_moves')
  })

  test('a piece whose packing our insurer approved starts with "exactly as approved"', () => {
    const items = packingChecklist({ packingType: 'sculpture', approvedPacking: true })
    expect(items[0].id).toBe('as_approved')
    expect(items[0].label).toContain('approved')
  })

  test('says what is missing: each item, then each photo step short of its minimum', () => {
    const items = packingChecklist({ packingType: 'works_on_paper', approvedPacking: false })
    const all = items.map((item) => item.id)
    const photos = (work: number, parcel: number) => [
      ...Array.from({ length: work }, () => ({ step: 'work' as const })),
      ...Array.from({ length: parcel }, () => ({ step: 'parcel' as const })),
    ]
    const [work, parcel] = PACKING_PHOTO_STEPS
    expect(work.id).toBe('work')
    expect(parcel.id).toBe('parcel')

    expect(packingMissing({ items, checked: all, photos: photos(work.min, parcel.min) })).toEqual(
      [],
    )
    // An unknown or repeated tick counts for nothing.
    expect(
      packingMissing({
        items,
        checked: [...all.slice(1), 'made_up', all[1]],
        photos: photos(work.min, parcel.min),
      }),
    ).toEqual([items[0].label])
    expect(
      packingMissing({ items, checked: all, photos: photos(work.min - 1, parcel.min + 5) }),
    ).toEqual([`${work.min} photos of ${work.label.toLowerCase()}`])
    expect(packingMissing({ items, checked: [], photos: [] })).toHaveLength(items.length + 2)
  })
})
