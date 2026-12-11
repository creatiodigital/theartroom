import type { NextRequest } from 'next/server'

import { getActor } from '@/lib/gallerists/actor'
import {
  adminAnswer,
  adminFailed,
  isUuid,
  readObject,
  refuseOutsiders,
} from '@/lib/newsletter/adminApi'
import { isStartedFrom } from '@/lib/newsletter/blocks'
import { createIssue, duplicateIssue } from '@/lib/newsletter/issues'

const isPick = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64

/** Admin › Newsletter › New issue, and Duplicate (docs/newsletter N5): a new draft. */
export async function POST(request: NextRequest) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const actor = await getActor()
  const body = await readObject(request)
  if (!actor || !body) return adminAnswer({ error: 'Invalid request.' }, 400)

  try {
    if (body.duplicateOf !== undefined) {
      if (!isUuid(body.duplicateOf)) return adminAnswer({ error: 'Invalid request.' }, 400)
      const copy = await duplicateIssue(body.duplicateOf, actor.person.id)
      return copy ? adminAnswer({ id: copy }) : adminAnswer({ error: 'Not found.' }, 404)
    }
    const { startedFrom, pickedId } = body
    if (!isStartedFrom(startedFrom) || (startedFrom !== 'blank' && !isPick(pickedId))) {
      return adminAnswer({ error: 'Invalid request.' }, 400)
    }
    const id = await createIssue(startedFrom, isPick(pickedId) ? pickedId : '', actor.person.id)
    return id
      ? adminAnswer({ id })
      : adminAnswer({ error: 'It isn’t on the site any more. Please pick another.' }, 404)
  } catch (error) {
    return adminFailed('create', error, "Couldn't start the newsletter. Please try again.")
  }
}
