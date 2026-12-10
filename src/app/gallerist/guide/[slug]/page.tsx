import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { GuideArticle } from '@/components/guide/GuideArticle'
import { findGuideArticle } from '@/content/guide'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findGuideArticle('gallerist', (await params).slug)
  return {
    title: { absolute: `${article?.title ?? 'Guide'} — The Art Room` },
    robots: { index: false, follow: false },
  }
}

/** One article of the gallerist pages' guide. */
export default async function GalleristGuideArticlePage({ params }: Props) {
  const article = findGuideArticle('gallerist', (await params).slug)
  if (!article) notFound()
  return <GuideArticle article={article} viewer="gallerist" />
}
