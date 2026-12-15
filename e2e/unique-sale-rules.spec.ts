import { expect, test } from '@playwright/test'

import {
  addDays,
  customerTotalCents,
  nextStatuses,
  payableAt,
  phaseOf,
  refOf,
  saleMoney,
  tabOf,
  whyNot,
  type SaleFacts,
} from '@/lib/uniqueSales/sale'

/**
 * The rules of an original's sale (docs/unique-sales UQ9–UQ13), pure: what is frozen, which stage
 * comes next, what each one needs, and when the artist's share is payable.
 */

const NOW = new Date('2026-12-14T12:00:00Z')
const days = (n: number) => addDays(NOW, n)

const facts = (over: Partial<SaleFacts> = {}): SaleFacts => ({
  status: 'awaiting_payment',
  deliveryMethod: 'courier',
  riskNote: null,
  insuranceRef: null,
  trackingRef: null,
  returnsUntil: null,
  artistInvoiceAt: null,
  hasBuyerInvoice: false,
  packedAt: null,
  ...over,
})

test.describe('the money', () => {
  test('the commission comes out of the price and the insurance out of the commission', () => {
    expect(
      saleMoney({ priceCents: 145_000, commissionPct: 25, insurancePct: 1, method: 'courier' }),
    ).toEqual({
      artistCents: 108_750,
      galleryCents: 36_250,
      insurancePct: 1,
      insuranceCents: 1_450,
      galleryKeepsCents: 34_800,
    })
  })

  test('both shares always add up to the price, to the cent', () => {
    for (const [priceCents, commissionPct] of [
      [99_999, 33.3],
      [100_001, 12.5],
      [1, 50],
    ]) {
      const { artistCents, galleryCents } = saleMoney({
        priceCents,
        commissionPct,
        insurancePct: 1,
        method: 'courier',
      })
      expect(artistCents + galleryCents).toBe(priceCents)
    }
  })

  test('no insurance when no courier carries it', () => {
    for (const method of ['collect', 'artist_delivers', 'artist_ships'] as const) {
      expect(
        saleMoney({ priceCents: 145_000, commissionPct: 25, insurancePct: 1, method }),
      ).toMatchObject({ insurancePct: null, insuranceCents: null, galleryKeepsCents: 36_250 })
    }
  })

  test('the buyer’s total is the piece and its shipping', () => {
    expect(customerTotalCents({ priceCents: 145_000, shippingCents: 4_350 })).toBe(149_350)
    expect(customerTotalCents({ priceCents: 145_000, shippingCents: null })).toBe(145_000)
  })
})

test.describe('the stages', () => {
  test('one way on at a time, and out only before the buyer pays', () => {
    // Only the artist's Yes moves it on (UQ18): the owner can only release it meanwhile.
    expect(nextStatuses(facts({ status: 'awaiting_artist' }))).toEqual(['released'])
    expect(nextStatuses(facts())).toEqual(['paid', 'released'])
    expect(nextStatuses(facts({ status: 'paid' }))).toEqual(['packing'])
    expect(nextStatuses(facts({ status: 'packing' }))).toEqual(['ready_for_pickup'])
    expect(nextStatuses(facts({ status: 'ready_for_pickup' }))).toEqual(['shipped'])
    expect(nextStatuses(facts({ status: 'shipped' }))).toEqual(['delivered'])
    expect(nextStatuses(facts({ status: 'delivered' }))).toEqual(['artist_paid'])
    expect(nextStatuses(facts({ status: 'artist_paid' }))).toEqual([])
    expect(nextStatuses(facts({ status: 'released' }))).toEqual([])
  })

  test('a piece handed over in person goes from ready to delivered', () => {
    for (const deliveryMethod of ['collect', 'artist_delivers'] as const) {
      expect(nextStatuses(facts({ status: 'ready_for_pickup', deliveryMethod }))).toEqual([
        'delivered',
      ])
    }
    expect(
      nextStatuses(facts({ status: 'ready_for_pickup', deliveryMethod: 'artist_ships' })),
    ).toEqual(['shipped'])
  })

  test('a stage can’t be skipped', () => {
    expect(whyNot(facts(), 'shipped', NOW)).toContain('can’t go')
    expect(whyNot(facts({ status: 'paid' }), 'released', NOW)).toContain('can’t go')
    expect(whyNot(facts({ status: 'released' }), 'paid', NOW)).toContain('can’t go')
  })

  test('no pickup of a parcel before its artist has packed it, with its photos', () => {
    const packing = facts({ status: 'packing', insuranceRef: 'SEC-1' })
    expect(whyNot(packing, 'ready_for_pickup', NOW)).toContain('mark it as packed')
    expect(
      whyNot({ ...packing, deliveryMethod: 'artist_ships' }, 'ready_for_pickup', NOW),
    ).toContain('mark it as packed')
    expect(whyNot({ ...packing, packedAt: NOW }, 'ready_for_pickup', NOW)).toBeNull()
    // Handed over in person: nothing is packed.
    expect(whyNot({ ...packing, deliveryMethod: 'collect' }, 'ready_for_pickup', NOW)).toBeNull()
  })

  test('no pickup without the Secursus reference', () => {
    const packing = facts({ status: 'packing', packedAt: NOW })
    expect(whyNot(packing, 'ready_for_pickup', NOW)).toContain('Secursus reference')
    expect(whyNot({ ...packing, insuranceRef: '  ' }, 'ready_for_pickup', NOW)).toContain(
      'Secursus reference',
    )
    expect(whyNot({ ...packing, insuranceRef: 'SEC-1' }, 'ready_for_pickup', NOW)).toBeNull()
    // Nothing is insured when the courier isn't the gallery's.
    expect(whyNot({ ...packing, deliveryMethod: 'collect' }, 'ready_for_pickup', NOW)).toBeNull()
  })

  test('no shipment without a tracking number and the buyer’s invoice', () => {
    const ready = facts({ status: 'ready_for_pickup', insuranceRef: 'SEC-1' })
    expect(whyNot({ ...ready, hasBuyerInvoice: true }, 'shipped', NOW)).toContain('tracking number')
    expect(whyNot({ ...ready, trackingRef: '123' }, 'shipped', NOW)).toContain('buyer’s invoice')
    expect(
      whyNot({ ...ready, trackingRef: '123', hasBuyerInvoice: true }, 'shipped', NOW),
    ).toBeNull()
  })

  test('a piece handed over in person needs the buyer’s invoice first', () => {
    const ready = facts({ status: 'ready_for_pickup', deliveryMethod: 'collect' })
    expect(whyNot(ready, 'delivered', NOW)).toContain('buyer’s invoice')
    expect(whyNot({ ...ready, hasBuyerInvoice: true }, 'delivered', NOW)).toBeNull()
  })

  test('without the courier, who carries the risk is written before the payment', () => {
    const collect = facts({ deliveryMethod: 'collect' })
    expect(whyNot(collect, 'paid', NOW)).toContain('risk')
    expect(
      whyNot({ ...collect, riskNote: 'The buyer, from the handover.' }, 'paid', NOW),
    ).toBeNull()
    expect(whyNot(facts(), 'paid', NOW)).toBeNull()
  })
})

test.describe('paying the artist', () => {
  const delivered = (over: Partial<SaleFacts> = {}) =>
    facts({ status: 'delivered', returnsUntil: days(-1), artistInvoiceAt: days(-5), ...over })

  test('only after the return window, against their invoice', () => {
    expect(whyNot(delivered(), 'artist_paid', NOW)).toBeNull()
    expect(whyNot(delivered({ returnsUntil: days(1) }), 'artist_paid', NOW)).toContain(
      'return window',
    )
    expect(whyNot(delivered({ artistInvoiceAt: null }), 'artist_paid', NOW)).toContain(
      'artist’s invoice',
    )
  })

  test('payable from the later of the two', () => {
    expect(payableAt(delivered(), NOW)).toEqual(days(-1))
    expect(payableAt(delivered({ returnsUntil: days(-9) }), NOW)).toEqual(days(-5))
    expect(payableAt(delivered({ returnsUntil: days(1) }), NOW)).toBeNull()
    expect(payableAt(delivered({ artistInvoiceAt: null }), NOW)).toBeNull()
  })

  test('still the same moment once paid; never for a sale that was refunded or is on its way', () => {
    expect(payableAt(delivered({ status: 'artist_paid' }), NOW)).toEqual(days(-1))
    for (const status of ['shipped', 'return_requested', 'refunded', 'released'] as const) {
      expect(payableAt(delivered({ status }), NOW), status).toBeNull()
    }
  })
})

test.describe('the list', () => {
  test('a delivered sale moves on by itself when its window closes', () => {
    const delivered = facts({ status: 'delivered', returnsUntil: days(1) })
    expect(phaseOf(delivered, NOW)).toBe('return_window')
    expect(phaseOf(delivered, days(2))).toBe('artist_to_pay')
  })

  test('every sale is in one tab', () => {
    const tab = (status: SaleFacts['status'], returnsUntil: Date | null = null) =>
      tabOf(phaseOf(facts({ status, returnsUntil }), NOW))
    expect(tab('awaiting_artist')).toBe('artist-confirms')
    expect(tab('on_hold')).toBe('on-hold')
    expect(tab('awaiting_payment')).toBe('awaiting-payment')
    for (const status of ['paid', 'packing', 'ready_for_pickup'] as const) {
      expect(tab(status), status).toBe('packing')
    }
    expect(tab('shipped')).toBe('shipped')
    expect(tab('delivered', days(3))).toBe('return-window')
    expect(tab('delivered', days(-3))).toBe('artist-to-pay')
    for (const status of ['return_requested', 'refunded', 'lost_or_damaged'] as const) {
      expect(tab(status), status).toBe('returns')
    }
    expect(tab('released')).toBe('released')
    expect(tab('artist_paid')).toBe('done')
  })

  test('references run UP-0001, UP-0002…', () => {
    expect(refOf(1)).toBe('UP-0001')
    expect(refOf(42)).toBe('UP-0042')
    expect(refOf(12_345)).toBe('UP-12345')
  })
})
