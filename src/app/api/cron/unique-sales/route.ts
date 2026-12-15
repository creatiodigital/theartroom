import crypto from 'node:crypto'

import { NextRequest, NextResponse } from 'next/server'

import { followUpArtistAsks } from '@/lib/uniqueSales/artistAnswer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Hourly (vercel.json): the artists asked about a sale of their original (docs/unique-sales UQ18)
 * get one reminder after 24 hours, and a sale they don't answer in 48 is released. Vercel Cron sends
 * `Authorization: Bearer <CRON_SECRET>`; anything else is refused.
 */
export async function GET(req: NextRequest) {
  const expected = process.env.CRON_SECRET
  if (!expected) {
    console.error('[cron/unique-sales] CRON_SECRET not configured.')
    return NextResponse.json({ error: 'Cron not configured.' }, { status: 500 })
  }
  const a = Buffer.from(req.headers.get('authorization') ?? '')
  const b = Buffer.from(`Bearer ${expected}`)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  await followUpArtistAsks()
  return NextResponse.json({ ok: true })
}
