import { NextResponse } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** GET — how many exhibitions wait for the admin's review (docs/gallerists G2: the menu badge). */
export async function GET() {
  const { error } = await requirePermission('exhibition.review')
  if (error) return error
  const count = await prisma.exhibition.count({ where: { stage: 'submitted' } })
  return NextResponse.json({ count })
}
