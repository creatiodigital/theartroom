import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { auth } from '@/auth'
import { IssueEditor } from '@/components/admin/newsletter/IssueEditor'
import { SentIssue } from '@/components/admin/newsletter/SentIssue'
import { isAdminOrAbove } from '@/lib/authUtils'
import { isUuid } from '@/lib/newsletter/adminApi'
import { isStartedFrom, storedBlocks } from '@/lib/newsletter/blocks'
import { newsletterDay } from '@/lib/newsletter/dates'
import { pickableContent } from '@/lib/newsletter/issueContent'
import { previewHtml } from '@/lib/newsletter/issues'
import { newsletterSender } from '@/lib/newsletter/mail'
import { issueProgress } from '@/lib/newsletter/sendIssue'
import prisma from '@/lib/prisma'

export const metadata: Metadata = {
  title: { absolute: 'Newsletter — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Gallery › Newsletter › one issue: the editor while a draft, then how it went. */
export default async function NewsletterIssuePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!isAdminOrAbove(session?.user?.userType)) notFound()

  const { id } = await params
  const issue = isUuid(id) ? await prisma.newsletterIssue.findUnique({ where: { id } }) : null
  if (!issue) notFound()

  const blocks = storedBlocks(issue.blocks)
  const [html, progress] = await Promise.all([
    previewHtml({ ...issue, blocks }),
    issueProgress(issue.id),
  ])
  const inbox = {
    sender: newsletterSender().from,
    subject: issue.subject,
    preheader: issue.preheader,
  }

  if (issue.status !== 'draft' && progress) {
    return (
      <SentIssue
        id={issue.id}
        slug={issue.slug}
        day={issue.sentAt ? newsletterDay(issue.sentAt) : ''}
        progress={progress}
        inbox={inbox}
        html={html}
      />
    )
  }

  const [content, subscribers] = await Promise.all([
    pickableContent(),
    prisma.newsletterSubscriber.count({ where: { status: 'subscribed' } }),
  ])
  return (
    <IssueEditor
      // Another issue is another editor: nothing typed here may reach it.
      key={issue.id}
      id={issue.id}
      startedFrom={isStartedFrom(issue.startedFrom) ? issue.startedFrom : 'blank'}
      initial={{ subject: issue.subject, preheader: issue.preheader, blocks }}
      savedAt={issue.updatedAt.toISOString()}
      sender={inbox.sender}
      html={html}
      content={content}
      subscribers={subscribers}
    />
  )
}
