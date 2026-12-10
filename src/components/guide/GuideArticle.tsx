import Link from 'next/link'
import { ArrowRight } from '@phosphor-icons/react/dist/ssr'

import {
  GUIDE_BASE,
  GUIDE_GROUPS,
  guideArticlesFor,
  type GuideArticle as Article,
} from '@/content/guide'
import { guideOutline } from '@/content/guide/outline'
import { GUIDE_CLIPS, isClipId } from '@/content/guide/shots'
import type { GuideViewer } from '@/content/guide/types'

import { ShotFrame, clipFacts, guideComponents } from './blocks'
import { PrintButton } from './PrintButton'
import { TellUs } from './TellUs'
import { articleLine } from './articleLine'

import styles from './Guide.module.scss'

/**
 * One article (designs/guide-article.dc.html): the way back to the guide and Print, the title, the
 * line under it, the clip of the whole task, the steps, then the next article and "Out of date? Tell
 * us" (GU5). The same page for
 * artists and gallerists, each in their own shell.
 */
export function GuideArticle({ article, viewer }: { article: Article; viewer: GuideViewer }) {
  const base = GUIDE_BASE[viewer]
  const group = GUIDE_GROUPS.find((g) => g.id === article.group)
  const readable = guideArticlesFor(viewer)
  const next = readable[readable.findIndex((a) => a.slug === article.slug) + 1] ?? null
  const { Content } = article
  const heroClip = article.hero?.clip ? clipFacts(article.hero.clip) : undefined
  // What the clip shows, in words (it may be one of the article's tasks, not all of them).
  const heroClipName =
    article.hero?.clip && isClipId(article.hero.clip) ? GUIDE_CLIPS[article.hero.clip].name : null

  return (
    <article className={styles.article} data-guide-print>
      <div className={styles.articleHead}>
        <div className={styles.toolbar}>
          <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
            <Link href={base}>Guide</Link>
            <span aria-hidden>/</span>
            <span>{group?.title}</span>
          </nav>
          <PrintButton />
        </div>
        <h1 className={styles.pageTitle}>{article.title}</h1>
        <p className={styles.meta}>
          {articleLine(article, guideOutline(article.slug).steps)} · Updated{' '}
          {formatReviewed(article.reviewed)}
        </p>
      </div>

      {article.hero && (
        <figure className={styles.figure}>
          <ShotFrame
            id={(article.hero.clip ?? article.hero.shot) as string}
            kind={article.hero.clip ? 'clip' : 'shot'}
            className={styles.hero}
          />
          {heroClip && heroClipName && (
            <figcaption className={styles.caption}>
              {heroClipName}, in {heroClip.seconds} seconds. Loops, no sound.
            </figcaption>
          )}
        </figure>
      )}

      <Content components={guideComponents(viewer)} />

      <div className={styles.foot}>
        {next && (
          <Link href={`${base}/${next.slug}`} className={styles.nextCard}>
            <span className={styles.nextText}>
              <span className={styles.nextLabel}>Next</span>
              <span className={styles.nextTitle}>{next.title}</span>
            </span>
            <ArrowRight size={18} weight="light" aria-hidden />
          </Link>
        )}
        <TellUs
          look="card"
          question="Out of date?"
          message={`About the guide article “${article.title}”: `}
        />
      </div>
    </article>
  )
}

const REVIEWED = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "2026-12-09" → "Dec 9, 2026". */
export function formatReviewed(date: string): string {
  return REVIEWED.format(new Date(`${date}T00:00:00Z`))
}
