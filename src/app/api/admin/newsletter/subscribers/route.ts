import type { NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import {
  adminAnswer,
  adminFailed,
  isUuid,
  readObject,
  refuseOutsiders,
} from '@/lib/newsletter/adminApi'
import prisma from '@/lib/prisma'

/** The most one delete takes: ten pages of the list. */
const MAX_IDS = 500

/**
 * Admin › Subscribers › Delete (docs/newsletter N5): one or many, for good, and nobody is told.
 * The audit log keeps how many, never an address.
 */
export async function DELETE(request: NextRequest) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal

  const ids = (await readObject(request))?.ids
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS || !ids.every(isUuid)) {
    return adminAnswer({ error: 'Invalid request.' }, 400)
  }
  try {
    const { count } = await prisma.newsletterSubscriber.deleteMany({ where: { id: { in: ids } } })
    if (count > 0) {
      await recordAudit(await getActor(), {
        action: 'subscribers.delete',
        details: { subscribers: count },
      })
    }
    return adminAnswer({ deleted: count })
  } catch (error) {
    return adminFailed('subscribers-delete', error, "Couldn't delete. Please try again.")
  }
}
