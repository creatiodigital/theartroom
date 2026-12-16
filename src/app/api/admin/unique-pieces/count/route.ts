import { NextResponse } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { countToApprove } from '@/lib/uniqueSales/approval'

export const dynamic = 'force-dynamic'

/** GET: how many originals wait for approval (the menu badge; docs/unique-sales UQ5). */
export async function GET() {
  const { error } = await requirePermission('original.control')
  if (error) return error
  return NextResponse.json({ count: await countToApprove() })
}
