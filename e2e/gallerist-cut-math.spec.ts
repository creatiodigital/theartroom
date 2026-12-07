import { expect, test } from '@playwright/test'

import {
  cutFor,
  formatCutPct,
  galleristCutCents,
  NO_CUT,
  parseCutPct,
  youKeepCents,
} from '@/lib/galleristCut/cutMath'

/**
 * The gallerist's cut, pure maths (docs/gallerist-cut GC1/GC6): a % of the line's gallery
 * commission, rounded half up to the cent (Q-GC3); "you keep" is the rest; which lines get one.
 * No rate in here comes from the app: these are inputs, as SiteSettings and the artist would give.
 */

test('the cut rounds half up to the cent, and the two parts always add up to the commission', () => {
  expect(galleristCutCents(6000, 25)).toBe(1500)
  expect(galleristCutCents(6001, 25)).toBe(1500) // 1500.25
  expect(galleristCutCents(6002, 25)).toBe(1501) // 1500.5 → up
  expect(galleristCutCents(6003, 25)).toBe(1501) // 1500.75
  expect(galleristCutCents(999, 12.5)).toBe(125) // 124.875
  expect(galleristCutCents(1, 50)).toBe(1) // 0.5 → up
  expect(galleristCutCents(5000, 0)).toBe(0)
  expect(galleristCutCents(5000, 100)).toBe(5000)
  // Floating point never moves a cent: 0.1 + 0.2 style inputs.
  expect(galleristCutCents(10000, 0.1 + 0.2)).toBe(30)
  expect(galleristCutCents(4350, 33.3)).toBe(1449) // 1448.55 → 1449

  for (const commission of [0, 1, 99, 1234, 6001, 99999]) {
    for (const pct of [0, 0.1, 12.5, 20, 33.3, 99.9, 100]) {
      const cut = galleristCutCents(commission, pct)
      expect(cut).toBeGreaterThanOrEqual(0)
      expect(cut).toBeLessThanOrEqual(commission)
      expect(cut + youKeepCents(commission, cut)).toBe(commission)
    }
  }
})

test('a cut the admin types: 0 to 100, at most one decimal', () => {
  expect(parseCutPct('20')).toBe(20)
  expect(parseCutPct(' 12.5 ')).toBe(12.5)
  expect(parseCutPct('12,5')).toBe(12.5)
  expect(parseCutPct('0')).toBe(0)
  expect(parseCutPct('100')).toBe(100)
  expect(parseCutPct(15)).toBe(15)
  for (const bad of ['', '-1', '100.1', '101', '12.55', 'abc', '1e2', null, undefined, NaN]) {
    expect(parseCutPct(bad)).toBeNull()
  }
  expect(formatCutPct(20)).toBe('20%')
  expect(formatCutPct(12.5)).toBe('12.5%')
  expect(formatCutPct(0)).toBe('0%')
})

test('which lines get a cut: only an artist with a gallerist and a cut set', () => {
  const gallerist: { id: string; galleristStatus: string | null; galleristCutEnabled: boolean } = {
    id: 'g1',
    galleristStatus: 'active',
    galleristCutEnabled: true,
  }
  const artist = (pct: number | null, managedBy: typeof gallerist | null = gallerist) => ({
    id: 'a1',
    galleristCutPct: pct,
    managedBy,
  })

  expect(cutFor(artist(20), 6000)).toEqual({
    galleristUserId: 'g1',
    galleristCutPct: 20,
    galleristCents: 1200,
  })
  // 0% set on purpose is a cut of 0, stored as such.
  expect(cutFor(artist(0), 6000)).toEqual({
    galleristUserId: 'g1',
    galleristCutPct: 0,
    galleristCents: 0,
  })
  // An invited gallerist can already have artists.
  expect(
    cutFor(artist(10, { ...gallerist, galleristStatus: 'invited' }), 6000).galleristCents,
  ).toBe(600)
  // No cut set yet (decision 11).
  expect(cutFor(artist(null), 6000)).toEqual(NO_CUT)
  // Managed by The Art Room.
  expect(cutFor(artist(20, null), 6000)).toEqual(NO_CUT)
  // A manager who isn't a gallerist (any more).
  expect(cutFor(artist(20, { ...gallerist, galleristStatus: 'deactivated' }), 6000)).toEqual(NO_CUT)
  expect(cutFor(artist(20, { ...gallerist, galleristStatus: null }), 6000)).toEqual(NO_CUT)
  // Their cut is off (the cut switch).
  expect(cutFor(artist(20, { ...gallerist, galleristCutEnabled: false }), 6000)).toEqual(NO_CUT)
  // A gallerist's own artworks are artist sales, never cuts.
  expect(cutFor({ id: 'g1', galleristCutPct: 20, managedBy: gallerist }, 6000)).toEqual(NO_CUT)
  // An unknown artist.
  expect(cutFor(null, 6000)).toEqual(NO_CUT)
  // A stored value out of range is never used.
  expect(cutFor(artist(140), 6000)).toEqual(NO_CUT)
})
