import { PrismaNeon } from '@prisma/adapter-neon'

import { PrismaClient } from '../generated/prisma/client'
import { PRIVATE_ARTWORK_OMIT } from './artworkFields'
import { PRIVATE_SALE_OMIT, PRIVATE_SETTINGS_OMIT } from './uniqueSales/saleFields'
import { PRIVATE_USER_OMIT } from './userFields'

// Supabase uses Neon under the hood, so we use the Neon adapter
// POSTGRES_PRISMA_URL is the connection pooler URL from Supabase
const connectionString = process.env.POSTGRES_PRISMA_URL

if (!connectionString) {
  throw new Error('POSTGRES_PRISMA_URL is required. Make sure Supabase is connected.')
}

// PrismaNeon expects a PoolConfig object with connectionString
const adapter = new PrismaNeon({ connectionString })

// The unique pieces' private fields, the artists' pickup addresses, a sale's gallerist cut and the
// gallery's bank details are left out of every query unless one names them (docs/unique-sales UQ1, UQ9).
const createClient = () =>
  new PrismaClient({
    adapter,
    omit: {
      artwork: PRIVATE_ARTWORK_OMIT,
      user: PRIVATE_USER_OMIT,
      uniqueSale: PRIVATE_SALE_OMIT,
      siteSettings: PRIVATE_SETTINGS_OMIT,
    },
  })

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> }

const prisma = globalForPrisma.prisma || createClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export default prisma
