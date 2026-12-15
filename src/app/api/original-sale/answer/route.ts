import { NextRequest, NextResponse } from 'next/server'

import { getClientIp } from '@/lib/getClientIp'
import { rateLimit } from '@/lib/rateLimit'
import { answerByLink } from '@/lib/uniqueSales/artistAnswer'

/**
 * The artist's answer from their email's page (docs/unique-sales UQ18): no sign-in, the signed link
 * is the only key, so there is no cookie to forge a request with. A link this server didn't sign is
 * refused before the database is read; the limit per address only stops a flood.
 */

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: NextRequest) {
  const limited = await rateLimit({
    name: 'sale-answer',
    key: getClientIp(request),
    limit: 60,
    windowSeconds: 60,
  })
  if (!limited.success) return json({ error: 'Too many tries. Please try again later.' }, 429)
  let body: { token?: unknown; answer?: unknown; pickupDate?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }
  const result = await answerByLink(body?.token, {
    answer: body?.answer,
    pickupDate: body?.pickupDate,
  })
  if (!result.ok) return json({ error: result.error, closed: result.closed }, result.status)
  return json({ ok: true })
}
