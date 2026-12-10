import Link from 'next/link'
import { Cube } from '@phosphor-icons/react/dist/ssr'

import { EDITOR_TOOLS } from '@/components/editview/Menu/editorTools'
import { GUIDE_BASE, GUIDE_GROUPS, guideArticlesFor, guideToolOf } from '@/content/guide'
import { guideOutline } from '@/content/guide/outline'
import { GUIDE_CLIPS, isClipId } from '@/content/guide/shots'
import type { GuideViewer } from '@/content/guide/types'

import { articleLine } from './articleLine'
import { clipFacts, Compare, Journey, Shot, ShotFrame, type JourneyStep } from './blocks'
import { GuideIndex, type GuideIndexCard } from './GuideIndex'
import { GuideTour, type GuideTourChapter } from './GuideTour'
import { TellUs } from './TellUs'

import styles from './Guide.module.scss'

/** The five steps on the home, each to its article once it is written (README "Articles"). */
const JOURNEY: (JourneyStep & { slug?: string })[] = [
  { title: 'Create', who: 'Your exhibition', slug: 'create-an-exhibition' },
  { title: 'Hang', who: 'Works on the walls', slug: 'hanging-works-on-a-wall' },
  { title: 'Light & set up', who: 'Lamps, walls, floor', slug: 'lighting' },
  { title: 'Bake', who: 'Real light and shadow', slug: 'baking-the-room' },
  { title: 'Ready to publish', who: 'We open it to the public', slug: 'ready-to-publish' },
]

/**
 * /dashboard/guide and /gallerist/guide (designs/guide-home.dc.html): the search, "The editor
 * shows a draft", the five steps, the articles by group (artists don't see the gallerist group),
 * then "Something missing or out of date? Tell us" (GU5). First, "Start here": the articles'
 * clips as one tour (GU6).
 */
export function GuideHome({ viewer }: { viewer: GuideViewer }) {
  const base = GUIDE_BASE[viewer]
  const articles = guideArticlesFor(viewer)
  const written = new Set(articles.map((a) => a.slug))

  const cards: GuideIndexCard[] = articles.map((article) => {
    const outline = guideOutline(article.slug)
    const toolId = guideToolOf(article)
    const ToolIcon = toolId ? EDITOR_TOOLS[toolId].icon : null
    return {
      slug: article.slug,
      group: article.group,
      haystack: [article.title, article.summary, ...outline.headings].join(' ').toLowerCase(),
      card: (
        <Link href={`${base}/${article.slug}`} className={styles.card}>
          {article.thumb ? (
            <ShotFrame
              id={article.thumb}
              className={styles.cardShot}
              fit="cover"
              sizes="(max-width: 900px) 100vw, 360px"
            />
          ) : (
            <span aria-hidden className={styles.cardShot} />
          )}
          <span className={styles.cardBody}>
            {ToolIcon && <ToolIcon size={18} weight="light" aria-hidden />}
            <span className={styles.cardText}>
              <span className={styles.cardTitle}>{article.title}</span>
              <span className={styles.meta}>{articleLine(article, outline.steps)}</span>
            </span>
          </span>
        </Link>
      ),
    }
  })

  // "Start here": every recorded article clip, in the guide's order, which is the journey's.
  const tour: GuideTourChapter[] = articles.flatMap((article) => {
    const id = article.hero?.clip
    const facts = id ? clipFacts(id) : undefined
    if (!id || !facts || !isClipId(id)) return []
    return [
      {
        src: `/guide/clips/${id}.mp4?v=${facts.v}`,
        poster: `/guide/clips/${id}.webp?v=${facts.v}`,
        label: GUIDE_CLIPS[id].name,
        title: article.title,
        href: `${base}/${article.slug}`,
        seconds: facts.seconds,
      },
    ]
  })

  return (
    <div className={styles.home}>
      <GuideIndex groups={GUIDE_GROUPS} cards={cards}>
        {tour.length > 1 && <GuideTour chapters={tour} />}
        <section aria-labelledby="guide-draft" className={styles.panel}>
          <div className={styles.panelTitles}>
            <h2 id="guide-draft" className={styles.sectionTitle}>
              <Cube size={20} weight="light" aria-hidden />
              The editor shows a draft
            </h2>
            <p className={styles.lead}>
              Light, shadows and colors are only real after you bake. Judge the room after baking,
              never before.
            </p>
          </div>
          <Compare>
            <Shot id="room-draft">
              <strong>While editing</strong> · a draft, to place things
            </Shot>
            <Shot id="room-baked">
              <strong>After baking</strong> · what visitors will see
            </Shot>
          </Compare>
        </section>

        <section aria-labelledby="guide-journey" className={styles.group}>
          <h2 id="guide-journey" className={styles.sectionTitle}>
            The five steps
          </h2>
          <Journey
            steps={JOURNEY.map(({ slug, ...step }) => ({
              ...step,
              href: slug && written.has(slug) ? `${base}/${slug}` : undefined,
            }))}
          />
        </section>
      </GuideIndex>
      <TellUs look="bar" question="Something missing or out of date?" message="About the guide: " />
    </div>
  )
}
