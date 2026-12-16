import { NextResponse } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { countToAnswer } from '@/lib/inquiry/inquiries'

export const dynamic = 'force-dynamic'

/** GET: how many inquiries aren't handled yet (the menu badge; docs/unique-sales UQ10). */
export async function GET() {
  const { error } = await requirePermission('original.control')
  if (error) return error
  return NextResponse.json({ count: await countToAnswer() })
}
