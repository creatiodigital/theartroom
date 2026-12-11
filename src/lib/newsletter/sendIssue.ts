import { randomUUID } from 'node:crypto'
import { Resend, type CreateBatchOptions } from 'resend'

import { Prisma } from '@/generated/prisma/client'
import { renderIssueEmail } from '@/lib/emails/newsletterIssue'
import prisma from '@/lib/prisma'

import { isStartedFrom, storedBlocks, type StartedFrom } from './blocks'
import { freezeBlocks, resolveBlocks, type ResolvedBlock } from './issueContent'
import { freeSlug } from './issues'
import { issueLink, unsubscribeLink } from './links'
import { emailsAreOff, newsletterSender, unsubscribeHeaders } from './mail'
import { reportNewsletterError } from './subscribers'

/**
 * Sending an issue (docs/newsletter N5), up to 100 people per call to Resend. Every person has a
 * delivery row: queued → sending → sent / failed / skipped. A run can stop at any moment (a
 * deploy, a time limit, a lost connection) and the next one carries on; nobody gets it twice,
 * because each call to Resend carries its own key and Resend answers a repeated key with what it
 * did the first time.
 */

const resend = new Resend(process.env.RESEND_API_KEY)

const PER_CALL = 100
/** Resend takes a few calls a second. */
const PAUSE_MS = 700
/** Waiting after "too many requests". */
const SLOW_DOWN_MS = 5_000
/** A call with no answer stored after this was cut off: ask again, with its own key. */
const STALE_MS = 2 * 60_000
/** Resend remembers a key for 24 hours; past this, repeating a call could send twice. */
const KEY_LIFE_MS = 23 * 60 * 60_000
/** A run ends before the function's own 5 minutes; the page starts the next one. */
const RUN_MS = 240_000

const UNKNOWN = 'We don’t know whether it arrived.'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type StartResult = 'started' | 'not-ready' | 'nobody' | 'changed'

/** Draft → sending: what it says is fixed, and everyone subscribed right now is in. */
export async function startSend(issueId: string): Promise<StartResult> {
  const issue = await prisma.newsletterIssue.findUnique({ where: { id: issueId } })
  if (!issue || issue.status !== 'draft') return 'changed'
  const blocks = await freezeBlocks(storedBlocks(issue.blocks))
  if (!issue.subject.trim() || blocks.length === 0) return 'not-ready'
  const slug = await freeSlug(issue.subject, issue.id)

  return prisma.$transaction(
    async (tx) => {
      const people = await tx.newsletterSubscriber.findMany({
        where: { status: 'subscribed' },
        select: { id: true },
      })
      if (people.length === 0) return 'nobody'
      // Only the draft read above: a save or another Send in between stops this one.
      const { count } = await tx.newsletterIssue.updateMany({
        where: { id: issueId, status: 'draft', updatedAt: issue.updatedAt },
        data: {
          status: 'sending',
          slug,
          blocks: blocks as unknown as Prisma.InputJsonValue,
          sentAt: new Date(),
        },
      })
      if (count !== 1) return 'changed'
      await tx.newsletterDelivery.createMany({
        data: people.map((person) => ({ issueId, subscriberId: person.id })),
        skipDuplicates: true,
      })
      return 'started'
    },
    { timeout: 20_000 },
  )
}

/** Failed → in line again. How many. */
export async function retryFailed(issueId: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.newsletterDelivery.updateMany({
      where: { issueId, status: 'failed' },
      data: { status: 'queued', batch: null, error: null },
    })
    if (count > 0) {
      await tx.newsletterIssue.update({
        where: { id: issueId },
        data: { status: 'sending', failedCount: { decrement: count } },
      })
    }
    return count
  })
}

type SendingIssue = {
  id: string
  slug: string
  subject: string
  preheader: string
  startedFrom: StartedFrom
  blocks: ResolvedBlock[]
}

/** A call's name: when it was first made, so a very old one is never repeated. */
const newBatch = () => `${Date.now()}-${randomUUID()}`
const batchAge = (batch: string) => Date.now() - Number(batch.split('-')[0])

/** A call that was cut off, taken over by this run; null when there is none. */
async function takeStaleBatch(issueId: string): Promise<string | null> {
  const stale = {
    issueId,
    status: 'sending' as const,
    updatedAt: { lt: new Date(Date.now() - STALE_MS) },
  }
  const row = await prisma.newsletterDelivery.findFirst({
    where: stale,
    select: { batch: true },
  })
  if (!row?.batch) return null
  // Writing it makes it fresh again, so only one run gets it.
  const { count } = await prisma.newsletterDelivery.updateMany({
    where: { ...stale, batch: row.batch },
    data: { batch: row.batch, error: null },
  })
  return count > 0 ? row.batch : null
}

/** The next people in line, as one new call; null when nobody is left. */
async function takeNextBatch(issueId: string): Promise<string | null> {
  for (;;) {
    const next = await prisma.newsletterDelivery.findMany({
      where: { issueId, status: 'queued' },
      orderBy: { id: 'asc' },
      take: PER_CALL,
      select: { id: true },
    })
    if (next.length === 0) return null
    const batch = newBatch()
    const { count } = await prisma.newsletterDelivery.updateMany({
      where: { id: { in: next.map((row) => row.id) }, status: 'queued' },
      data: { status: 'sending', batch, error: null },
    })
    // Zero: another run took the same people first.
    if (count > 0) return batch
  }
}

type Outcome = { id: string; subscriberId: string; resendId: string | null; error: string | null }

/** What Resend said, kept all at once. */
async function keepOutcomes(issueId: string, outcomes: Outcome[]): Promise<void> {
  if (outcomes.length === 0) return
  const sent = outcomes.filter((o) => !o.error)
  const failed = outcomes.filter((o) => o.error)
  const values = Prisma.join(
    outcomes.map(
      (o) =>
        Prisma.sql`(${o.id}, ${o.error ? 'failed' : 'sent'}, ${o.resendId}::text, ${o.error}::text)`,
    ),
  )
  await prisma.$transaction([
    prisma.$executeRaw(Prisma.sql`
      UPDATE "NewsletterDelivery" AS d
      SET "status" = v.status::"NewsletterDeliveryStatus", "resendId" = v.resend_id,
          "error" = v.error, "updatedAt" = now()
      FROM (VALUES ${values}) AS v(id, status, resend_id, error)
      WHERE d."id" = v.id AND d."status" = 'sending'
    `),
    prisma.newsletterSubscriber.updateMany({
      where: { id: { in: sent.map((o) => o.subscriberId) } },
      data: { lastSentAt: new Date() },
    }),
    prisma.newsletterIssue.update({
      where: { id: issueId },
      data: { sentCount: { increment: sent.length }, failedCount: { increment: failed.length } },
    }),
  ])
}

/**
 * Back in line after a refusal. A call asked `again` keeps its key instead: the first time, it may
 * have gone out.
 */
const putBack = (issueId: string, batch: string, again: boolean, error: string | null) =>
  prisma.newsletterDelivery.updateMany({
    where: { issueId, batch, status: 'sending' },
    data: again ? { error } : { status: 'queued', batch: null, error },
  })

/** next: on to the next people; slow: wait first; stop: end this run. */
type After = 'next' | 'slow' | 'stop'

async function sendBatch(issue: SendingIssue, batch: string, again: boolean): Promise<After> {
  const rows = await prisma.newsletterDelivery.findMany({
    where: { issueId: issue.id, batch, status: 'sending' },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      subscriberId: true,
      subscriber: { select: { email: true, token: true, status: true } },
    },
  })

  if (batchAge(batch) > KEY_LIFE_MS) {
    await keepOutcomes(
      issue.id,
      rows.map(({ id, subscriberId }) => ({ id, subscriberId, resendId: null, error: UNKNOWN })),
    )
    return 'next'
  }

  // Unsubscribed since the send began: they don't get it.
  const left = rows.filter((row) => row.subscriber.status !== 'subscribed')
  if (left.length > 0) {
    await prisma.newsletterDelivery.updateMany({
      where: { id: { in: left.map((row) => row.id) }, status: 'sending' },
      data: { status: 'skipped', batch: null },
    })
  }
  const people = rows.filter((row) => row.subscriber.status === 'subscribed')
  if (people.length === 0) return 'next'

  const everyoneGotIt = (ids?: { id: string }[]) =>
    keepOutcomes(
      issue.id,
      people.map(({ id, subscriberId }, i) => ({
        id,
        subscriberId,
        resendId: ids?.[i]?.id ?? null,
        error: null,
      })),
    )

  if (emailsAreOff()) {
    await everyoneGotIt()
    return 'next'
  }

  const emails: CreateBatchOptions = people.map(({ subscriber: { email, token } }) => ({
    ...newsletterSender(),
    ...renderIssueEmail({
      ...issue,
      unsubscribeUrl: unsubscribeLink(token, issue.slug),
      browserUrl: issueLink(issue.slug),
    }),
    to: email,
    headers: unsubscribeHeaders(token, issue.slug),
  }))
  const { data, error } = await resend.batch.send(emails, {
    idempotencyKey: `newsletter/${issue.id}/${batch}`,
    batchValidation: 'permissive',
  })

  if (data) {
    // `data` holds only the accepted ones, in order; `errors` says which were refused.
    const refused = new Map(data.errors?.map((e) => [e.index, e.message]) ?? [])
    const ids = [...data.data]
    await keepOutcomes(
      issue.id,
      people.map(({ id, subscriberId }, i) => {
        const why = refused.get(i)
        return why
          ? { id, subscriberId, resendId: null, error: why.slice(0, 300) }
          : { id, subscriberId, resendId: ids.shift()?.id ?? null, error: null }
      }),
    )
    return 'next'
  }

  switch (error?.name) {
    case 'invalid_idempotent_request':
      // This call went out before, to a slightly different group (someone left in between).
      await everyoneGotIt()
      return 'next'
    case 'rate_limit_exceeded':
      await putBack(issue.id, batch, again, null)
      return 'slow'
    case 'concurrent_idempotent_requests':
      // The same call is being answered right now.
      return 'slow'
    case 'daily_quota_exceeded':
    case 'monthly_quota_exceeded':
      await putBack(
        issue.id,
        batch,
        again,
        error.name === 'daily_quota_exceeded'
          ? 'Resend’s daily limit is reached. Continue tomorrow.'
          : 'Resend’s monthly limit is reached.',
      )
      return 'stop'
  }

  reportNewsletterError('send', new Error(error?.name ?? 'unknown'))
  const status = error?.statusCode
  if (typeof status === 'number' && status >= 400 && status < 500) {
    // Refused outright, so nothing left: the same would happen to everyone after them.
    await putBack(
      issue.id,
      batch,
      again,
      'Resend refused the newsletter. Check its account, then continue.',
    )
  }
  // Anything else (Resend down, the connection lost): it may have gone out. The rows stay
  // "sending", and the next run asks again with the same key.
  return 'stop'
}

/** Send to everyone still in line, until done or out of time. Safe to call twice at once. */
export async function continueSend(issueId: string): Promise<void> {
  const until = Date.now() + RUN_MS
  try {
    const row = await prisma.newsletterIssue.findUnique({ where: { id: issueId } })
    if (!row || row.status !== 'sending') return
    const issue: SendingIssue = {
      id: row.id,
      slug: row.slug,
      subject: row.subject,
      preheader: row.preheader,
      startedFrom: isStartedFrom(row.startedFrom) ? row.startedFrom : 'blank',
      blocks: await resolveBlocks(storedBlocks(row.blocks)),
    }

    while (Date.now() < until) {
      const cutOff = await takeStaleBatch(issueId)
      const batch = cutOff ?? (await takeNextBatch(issueId))
      if (!batch) break
      const then = await sendBatch(issue, batch, cutOff !== null)
      if (then === 'stop') return
      await wait(then === 'slow' ? SLOW_DOWN_MS : PAUSE_MS)
    }

    const waiting = await prisma.newsletterDelivery.count({
      where: { issueId, status: { in: ['queued', 'sending'] } },
    })
    if (waiting === 0) {
      await prisma.newsletterIssue.updateMany({
        where: { id: issueId, status: 'sending' },
        data: { status: 'sent' },
      })
    }
  } catch (error) {
    reportNewsletterError('send', error)
  }
}

export type IssueProgress = {
  status: 'draft' | 'sending' | 'sent'
  sent: number
  failed: number
  /** Still to go. */
  waiting: number
  /** Why it stopped and needs the admin ("Resend's daily limit is reached…"). */
  stopped: string | null
  /** Nothing has moved for a while: the page starts it again. */
  stalled: boolean
  failures: { email: string; error: string }[]
  unsubscribed: { page: number; oneClick: number }
}

/** Where a sent issue stands: "Sending… 120 of 412", "Sent to 412 · 3 failed". */
export async function issueProgress(issueId: string): Promise<IssueProgress | null> {
  const issue = await prisma.newsletterIssue.findUnique({ where: { id: issueId } })
  if (!issue) return null
  const inLine = { issueId, status: { in: ['queued' as const, 'sending' as const] } }
  const [waiting, stopped, latest, failures] = await Promise.all([
    prisma.newsletterDelivery.count({ where: inLine }),
    prisma.newsletterDelivery.findFirst({
      where: { ...inLine, error: { not: null } },
      select: { error: true },
    }),
    prisma.newsletterDelivery.aggregate({ where: { issueId }, _max: { updatedAt: true } }),
    prisma.newsletterDelivery.findMany({
      where: { issueId, status: 'failed' },
      orderBy: { id: 'asc' },
      take: 100,
      select: { error: true, subscriber: { select: { email: true } } },
    }),
  ])
  const movedAt = latest._max.updatedAt?.getTime() ?? 0
  return {
    status: issue.status,
    sent: issue.sentCount,
    failed: issue.failedCount,
    waiting,
    stopped: stopped?.error ?? null,
    stalled: issue.status === 'sending' && Date.now() - movedAt > STALE_MS + 15_000,
    failures: failures.map((f) => ({ email: f.subscriber.email, error: f.error ?? UNKNOWN })),
    unsubscribed: { page: issue.unsubscribedPage, oneClick: issue.unsubscribedOneClick },
  }
}

/** "Send a test to me": the issue as it is now, marked, with an unsubscribe link that does nothing. */
export async function sendTest(
  issueId: string,
  to: string,
  nobodysToken: string,
): Promise<boolean> {
  const issue = await prisma.newsletterIssue.findUnique({ where: { id: issueId } })
  if (!issue) return false
  const email = renderIssueEmail({
    subject: issue.subject,
    preheader: issue.preheader,
    startedFrom: isStartedFrom(issue.startedFrom) ? issue.startedFrom : 'blank',
    blocks: await resolveBlocks(storedBlocks(issue.blocks)),
    unsubscribeUrl: unsubscribeLink(nobodysToken),
    browserUrl: issueLink(issue.slug),
  })
  if (emailsAreOff()) return true
  const { error } = await resend.emails.send({
    ...newsletterSender(),
    ...email,
    to,
    subject: `[Test] ${issue.subject || 'No subject yet'}`,
    headers: unsubscribeHeaders(nobodysToken),
  })
  if (error) throw new Error(`Resend refused the test: ${error.name}`)
  return true
}
