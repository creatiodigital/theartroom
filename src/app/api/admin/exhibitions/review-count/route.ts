import { NextResponse } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { READY_STAGES } from '@/lib/gallerists/stages'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** GET — how many exhibitions are marked ready to publish (the menu badge; owner, 2026-12-04). */
export async function GET() {
  const { error } = await requirePermission('exhibition.review')
  if (error) return error
  const count = await prisma.exhibition.count({ where: { stage: { in: [...READY_STAGES] } } })
  return NextResponse.json({ count })
}
