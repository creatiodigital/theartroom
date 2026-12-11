import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { auth } from '@/auth'
import { NewsletterIssues, type IssueRow } from '@/components/admin/newsletter/NewsletterIssues'
import { isAdminOrAbove } from '@/lib/authUtils'
import { newsletterDay } from '@/lib/newsletter/dates'
import { pickableContent } from '@/lib/newsletter/issueContent'
import prisma from '@/lib/prisma'

export const metadata: Metadata = {
  title: { absolute: 'Newsletter — The Art Room Admin' },
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

/** Admin · Gallery › Newsletter (docs/newsletter N5): every issue, the latest first. Admins only. */
export default async function NewsletterPage() {
  const session = await auth()
  if (!isAdminOrAbove(session?.user?.userType)) notFound()

  const [issues, content] = await Promise.all([
    prisma.newsletterIssue.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        subject: true,
        status: true,
        createdAt: true,
        sentAt: true,
        sentCount: true,
        failedCount: true,
        unsubscribedPage: true,
        unsubscribedOneClick: true,
      },
    }),
    pickableContent(),
  ])

  const rows: IssueRow[] = issues.map((issue) => ({
    id: issue.id,
    slug: issue.slug,
    subject: issue.subject,
    status: issue.status,
    day: newsletterDay(issue.sentAt ?? issue.createdAt),
    sent: issue.sentCount,
    failed: issue.failedCount,
    unsubscribed: issue.unsubscribedPage + issue.unsubscribedOneClick,
  }))

  return <NewsletterIssues rows={rows} content={content} />
}
