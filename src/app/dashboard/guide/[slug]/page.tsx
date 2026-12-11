import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { GuideArticle } from '@/components/guide/GuideArticle'
import { findGuideArticle, guideArticlesFor } from '@/content/guide'

type Props = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return guideArticlesFor('artist').map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = findGuideArticle('artist', (await params).slug)
  return {
    title: { absolute: `${article?.title ?? 'Guide'} — The Art Room` },
    robots: { index: false, follow: false },
  }
}

/** One article of the artist studio's guide. Artists never see the gallerist articles. */
export default async function StudioGuideArticlePage({ params }: Props) {
  const article = findGuideArticle('artist', (await params).slug)
  if (!article) notFound()
  return <GuideArticle article={article} viewer="artist" />
}
