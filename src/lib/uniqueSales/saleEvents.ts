import type { Prisma } from '@/generated/prisma'
import type { Actor } from '@/lib/gallerists/actor'
import prisma from '@/lib/prisma'

import type { SaleStatus } from './sale'

/**
 * The timeline of an original's sale (docs/unique-sales UQ11): one line for each change, with who and
 * when. Server only.
 */

/** Who signs a line: `admin:<id>` with their name then, Stripe, or nobody. */
export type Signer = { actor: string; actorName: string | null }

export const STRIPE: Signer = { actor: 'stripe', actorName: 'Stripe' }
/** The daily job. */
export const SYSTEM: Signer = { actor: 'system', actorName: 'By itself' }

export async function signerOf(actor: Actor): Promise<Signer> {
  const { person } = actor
  const row = await prisma.user.findUnique({
    where: { id: person.id },
    select: { name: true, lastName: true },
  })
  return {
    actor: `admin:${person.id}`,
    actorName: row ? `${row.name} ${row.lastName}`.trim() : person.name,
  }
}

export type SaleEventKind = 'status' | 'payment' | 'document' | 'details' | 'note'

export const saleEvent = (
  signer: Signer,
  kind: SaleEventKind,
  message: string,
  more: { from?: SaleStatus; to?: SaleStatus; payload?: Prisma.InputJsonValue } = {},
) => ({
  ...signer,
  kind,
  message,
  ...(more.from && { fromStatus: more.from }),
  ...(more.to && { toStatus: more.to }),
  ...(more.payload !== undefined && { payload: more.payload }),
})
