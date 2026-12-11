import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { auth } from '@/auth'
import { ContentFrame } from '@/components/ui/ContentPage/ContentFrame'
import { isAdminOrAbove } from '@/lib/authUtils'
import { renderIssueBody } from '@/lib/emails/newsletterIssue'
import { issueSlugOf } from '@/lib/newsletter/api'
import { isStartedFrom, storedBlocks } from '@/lib/newsletter/blocks'
import { newsletterDay } from '@/lib/newsletter/dates'
import { resolveBlocks } from '@/lib/newsletter/issueContent'
import prisma from '@/lib/prisma'

import styles from './page.module.scss'

export const dynamic = 'force-dynamic'

type PageProps = { params: Promise<{ slug: string }> }

/** The issue, if this visitor may read it: a draft is the admins' alone (its test email's link). */
const readIssue = cache(async (slug: string) => {
  const known = issueSlugOf(slug)
  const issue = known ? await prisma.newsletterIssue.findUnique({ where: { slug: known } }) : null
  if (!issue) return null
  if (issue.status !== 'draft') return issue
  const session = await auth()
  return isAdminOrAbove(session?.user?.userType) ? issue : null
})

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const issue = await readIssue((await params).slug)
  if (!issue) return { robots: { index: false, follow: false } }
  return {
    title: issue.subject || 'Newsletter',
    description: issue.preheader || undefined,
    ...(issue.status === 'draft' ? { robots: { index: false, follow: false } } : {}),
  }
}

/** A newsletter as a web page (docs/newsletter): "View in your browser", and the one to share. */
export default async function NewsletterIssuePage({ params }: PageProps) {
  const issue = await readIssue((await params).slug)
  if (!issue) notFound()

  const html = renderIssueBody(
    await resolveBlocks(storedBlocks(issue.blocks)),
    isStartedFrom(issue.startedFrom) ? issue.startedFrom : 'blank',
    'web',
  )

  return (
    <ContentFrame
      title={issue.subject || 'Newsletter'}
      subtitle={issue.sentAt ? newsletterDay(issue.sentAt) : undefined}
    >
      {/* The email's own body, built and cleaned by the server (lib/emails/newsletterIssue). */}
      <div className={styles.issue} dangerouslySetInnerHTML={{ __html: html }} />
    </ContentFrame>
  )
}
