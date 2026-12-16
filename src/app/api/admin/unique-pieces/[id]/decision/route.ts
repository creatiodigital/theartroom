import { NextResponse, type NextRequest } from 'next/server'

import { forbidden, getActor } from '@/lib/gallerists/actor'
import { APPROVE_ORIGINALS_REFUSED, canApproveOriginals } from '@/lib/gallerists/permissions'
import { captureError } from '@/lib/observability/captureError'
import { decideOriginal, type Decision } from '@/lib/uniqueSales/approval'

export const dynamic = 'force-dynamic'

const text = (value: unknown) => (typeof value === 'string' ? value : '')

function parseDecision(body: Record<string, unknown> | null): Decision | null {
  if (body?.decision === 'approve') return { decision: 'approve', seen: text(body.seen) }
  if (body?.decision === 'send-back') return { decision: 'send-back', note: text(body.note) }
  return null
}

/**
 * POST { decision: 'approve', seen } | { decision: 'send-back', note }: The Art Room's answer about
 * an original waiting for approval (docs/unique-sales UQ5). The super admin only.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getActor()
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!canApproveOriginals(actor)) return forbidden(APPROVE_ORIGINALS_REFUSED)

    const decision = parseDecision(await request.json().catch(() => null))
    if (!decision) return NextResponse.json({ error: 'Unknown decision.' }, { status: 400 })

    const { id } = await context.params
    const result = await decideOriginal(actor, id, decision)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ told: result.told })
  } catch (error) {
    captureError(error, { flow: 'admin', stage: 'original-decision' })
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
