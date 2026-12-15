import prisma from '@/lib/prisma'

/**
 * The launch switch (docs/unique-sales UQ16): while it is off, no visitor sees an original. The
 * specs that check what a visitor sees of one turn it on, and put back the owner's value after.
 */

export const setOriginalsOnSale = (on: boolean) =>
  prisma.siteSettings.upsert({
    where: { id: 1 },
    update: { originalsOnSale: on },
    create: { id: 1, originalsOnSale: on },
    select: { id: true },
  })

/** On for the spec; gives back what puts the owner's value back. */
export async function putOriginalsOnSale(): Promise<() => Promise<void>> {
  const before = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsOnSale: true },
  })
  await setOriginalsOnSale(true)
  return async () => {
    await setOriginalsOnSale(before?.originalsOnSale ?? false)
  }
}
