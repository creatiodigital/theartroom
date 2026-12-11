import { revalidatePath } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'

import { requireAdminOrAbove } from '@/lib/authUtils'
import { featureExhibition, orderFeatured, unfeatureExhibition } from '@/lib/exhibitions/featured'
import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { captureError } from '@/lib/observability/captureError'
import prisma from '@/lib/prisma'
import { isSameOrigin } from '@/lib/sameOrigin'

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64

/**
 * Admin › Exhibitions › Featured on the site (docs/exhibition-order EO2), admins only:
 * `{ action: 'feature' | 'unfeature', id }` or `{ action: 'order', ids }`.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return json({ error: 'Invalid request.' }, 403)
  const { error: authError } = await requireAdminOrAbove()
  if (authError) return authError

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const action = body?.action
  try {
    if (action === 'order') {
      const ids = body?.ids
      if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isId)) {
        return json({ error: 'Invalid request.' }, 400)
      }
      if (!(await orderFeatured(ids))) {
        return json({ error: 'The list changed in the meantime. Please try again.' }, 409)
      }
      await recordAudit(await getActor(), { action: 'exhibition.featureOrder' })
    } else if (action === 'feature' || action === 'unfeature') {
      const id = body?.id
      if (!isId(id)) return json({ error: 'Invalid request.' }, 400)
      const exhibition = await prisma.exhibition.findUnique({
        where: { id },
        select: { mainTitle: true },
      })
      if (!exhibition) return json({ error: 'Exhibition not found.' }, 404)
      if (action === 'unfeature') await unfeatureExhibition(id)
      else if (!(await featureExhibition(id))) {
        return json({ error: 'Only a published, current exhibition can be featured.' }, 409)
      }
      await recordAudit(await getActor(), {
        action: `exhibition.${action}`,
        record: { type: 'exhibition', id, label: exhibition.mainTitle },
      })
    } else {
      return json({ error: 'Invalid request.' }, 400)
    }
  } catch (error) {
    captureError(error, {
      flow: 'admin',
      stage: 'exhibitions-featured',
      fingerprint: ['admin:exhibitions-featured'],
    })
    return json({ error: "Couldn't save. Please try again." }, 500)
  }
  revalidatePath('/')
  return json({ success: true })
}
