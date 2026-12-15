import prisma from '@/lib/prisma'

import { closedFor, deadlineText } from './artistAnswer'
import {
  ARTIST_SALE_SELECT,
  artistSaleRow,
  dayText,
  madridDay,
  type ArtistStage,
} from './artistSale'
import { shipsAsParcel, type DeliveryMethod } from './sale'

/**
 * Gallerist › Sales, the originals of her artists while they're being sold (docs/unique-sales UQ21):
 * their stage, what the artist has to do next and by when, and her cut once it's fixed. Never the
 * buyer, where it goes or the pickup address: the server doesn't read them for this list. Server only.
 */

export type GalleristOriginalRow = {
  id: string
  ref: string
  title: string
  year: string | null
  imageUrl: string | null
  artistId: string
  artistName: string
  stage: ArtistStage
  /** In the artist's words: "Confirm by December 17", "Pack by Friday, December 18"… */
  stageLabel: string
  /** What the artist has to do next, and by when; empty when nothing. */
  waiting: string
  /** It waits for the artist: shown first. */
  theirTurn: boolean
  /** Her cut, fixed when the buyer pays; null before. */
  cutCents: number | null
}

/** Not over yet: a released sale is gone, a paid-out one is in her statements. */
const OPEN = { notIn: ['released', 'artist_paid'] }

export async function listGalleristOriginalSales(
  galleristId: string,
  now = new Date(),
): Promise<GalleristOriginalRow[]> {
  const sales = await prisma.uniqueSale.findMany({
    where: {
      status: OPEN,
      // Hers when her cut was fixed on it; otherwise, whoever manages the artist now.
      OR: [
        { galleristUserId: galleristId },
        { galleristUserId: null, artistUser: { managedById: galleristId } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    select: {
      ...ARTIST_SALE_SELECT,
      galleristUserId: true,
      galleristCents: true,
      artistUser: { select: { name: true, lastName: true } },
    },
  })
  const rows = sales.map((sale): GalleristOriginalRow => {
    const row = artistSaleRow(sale, now)
    const artist =
      (sale.piece as { artistName?: string }).artistName ??
      `${sale.artistUser.name} ${sale.artistUser.lastName}`.trim()
    const pickup = sale.pickupDate ? dayText(sale.pickupDate) : null
    const parcel = shipsAsParcel(sale.deliveryMethod as DeliveryMethod)
    const asked =
      sale.artistAskedAt && sale.artistAnswerBy
        ? closedFor(sale, sale.artistAskedAt, now) === null
        : false
    const waiting: Record<typeof row.stage, string> = {
      confirm:
        asked && sale.artistAnswerBy
          ? `${artist} answers by ${deadlineText(sale.artistAnswerBy)}.`
          : '',
      awaiting_payment: 'Waiting for the buyer’s payment.',
      pack: parcel
        ? `${artist} packs it${pickup ? ` by ${pickup}` : ''}, with the checklist and the photos.`
        : `${artist} keeps it ready${pickup ? ` for ${pickup}` : ''}.`,
      packed: 'We check the packing photos, then book its pickup.',
      ready_for_pickup:
        sale.deliveryMethod === 'courier'
          ? `The courier collects it${pickup ? ` on ${pickup}` : ''}.`
          : 'Handed over as agreed.',
      on_its_way: 'On its way to its buyer.',
      delivered: sale.artistInvoiceAt
        ? `The buyer can return it until ${sale.returnsUntil ? madridDay(sale.returnsUntil) : 'the end of the return window'}.`
        : `${artist} sends us their invoice.`,
      paid: '',
      canceled: '',
    }
    return {
      id: row.id,
      ref: row.ref,
      title: row.title,
      year: row.year,
      imageUrl: row.imageUrl,
      artistId: sale.artistUserId,
      artistName: artist,
      stage: row.stage,
      stageLabel: row.stageLabel,
      waiting: waiting[row.stage],
      theirTurn: row.theirTurn,
      cutCents: sale.galleristUserId === galleristId ? sale.galleristCents : null,
    }
  })
  return [...rows.filter((row) => row.theirTurn), ...rows.filter((row) => !row.theirTurn)]
}
