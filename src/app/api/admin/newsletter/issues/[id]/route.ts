import type { NextRequest } from 'next/server'

import {
  adminAnswer,
  adminFailed,
  isUuid,
  readObject,
  refuseOutsiders,
} from '@/lib/newsletter/adminApi'
import { PREHEADER_MAX, SUBJECT_MAX, parseBlocks } from '@/lib/newsletter/blocks'
import { deleteDraft, previewHtml, saveDraft } from '@/lib/newsletter/issues'
import { issueProgress } from '@/lib/newsletter/sendIssue'
import prisma from '@/lib/prisma'
import { sanitizeLine } from '@/utils/sanitizeLine'

export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

const NOT_FOUND = { error: 'Not found.' }
const lineOf = (value: unknown, max: number) =>
  typeof value === 'string' ? sanitizeLine(value).slice(0, max) : ''

/** How a sent issue is going (docs/newsletter N5): the page asks while it is going out. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  if (!isUuid(id)) return adminAnswer(NOT_FOUND, 404)
  const progress = await issueProgress(id)
  return progress ? adminAnswer(progress) : adminAnswer(NOT_FOUND, 404)
}

/** The editor's save, a moment after each change; it answers with the preview. Drafts only. */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  if (!isUuid(id)) return adminAnswer(NOT_FOUND, 404)
  const body = await readObject(request)
  if (!body || !Array.isArray(body.blocks)) return adminAnswer({ error: 'Invalid request.' }, 400)

  try {
    const content = {
      subject: lineOf(body.subject, SUBJECT_MAX),
      preheader: lineOf(body.preheader, PREHEADER_MAX),
      blocks: parseBlocks(body.blocks),
    }
    const saved = await saveDraft(id, content)
    if (!saved) return adminAnswer({ error: 'This newsletter was already sent or deleted.' }, 409)
    const issue = await prisma.newsletterIssue.findUnique({
      where: { id },
      select: { startedFrom: true },
    })
    const html = await previewHtml({ ...content, startedFrom: issue?.startedFrom ?? 'blank' })
    return adminAnswer({ ...saved, html })
  } catch (error) {
    return adminFailed('save', error, "Couldn't save. Please try again.")
  }
}

/** Delete a draft. A sent issue stays: its page is in people's inboxes. */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  if (!isUuid(id)) return adminAnswer(NOT_FOUND, 404)
  try {
    return (await deleteDraft(id)) ? adminAnswer({ success: true }) : adminAnswer(NOT_FOUND, 404)
  } catch (error) {
    return adminFailed('delete', error, "Couldn't delete the draft. Please try again.")
  }
}
