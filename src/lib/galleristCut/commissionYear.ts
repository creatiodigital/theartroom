import { PAID } from '@/lib/artistSales/listArtistSales'
import prisma from '@/lib/prisma'

import { addMoney, madridYearMonth, type CurrencyTotal } from './panelView'

/**
 * Analytics' "Gallery commission, this year" (docs/gallerist-cut GC3, admin-order-money §3): the
 * commission on every print whose order was Done in the year (the artist's Sales rows, rule 3; the
 * year of the payout in Europe/Madrid), what the gallerists' stored cuts took of it, and what the
 * gallery kept. Per currency. Server only.
 */
export type CommissionYear = {
  year: number
  commission: CurrencyTotal[]
  gallerists: CurrencyTotal[]
  kept: CurrencyTotal[]
}

export async function loadCommissionYear(year: number): Promise<CommissionYear> {
  // A day either side in UTC, then the exact Madrid year below.
  const window = {
    gte: new Date(Date.UTC(year - 1, 11, 31)),
    lt: new Date(Date.UTC(year + 1, 0, 2)),
  }
  const [items, singles] = await Promise.all([
    prisma.printOrderItem.findMany({
      where: { ...PAID, paidOutAt: window, order: { paymentStatus: { not: 'refunded' } } },
      select: {
        galleryCents: true,
        galleristCents: true,
        paidOutAt: true,
        order: { select: { currency: true } },
      },
    }),
    prisma.printOrder.findMany({
      where: {
        items: { none: {} },
        ...PAID,
        paidOutAt: window,
        paymentStatus: { not: 'refunded' },
      },
      select: { galleryCents: true, galleristCents: true, paidOutAt: true, currency: true },
    }),
  ])
  const lines = [...items.map((i) => ({ ...i, currency: i.order.currency })), ...singles].filter(
    (l) => l.paidOutAt && madridYearMonth(l.paidOutAt).year === year,
  )

  let commission: CurrencyTotal[] = []
  let gallerists: CurrencyTotal[] = []
  let kept: CurrencyTotal[] = []
  for (const line of lines) {
    const cut = line.galleristCents ?? 0
    commission = addMoney(commission, line.currency, line.galleryCents)
    gallerists = addMoney(gallerists, line.currency, cut)
    kept = addMoney(kept, line.currency, line.galleryCents - cut)
  }
  return { year, commission, gallerists, kept }
}
