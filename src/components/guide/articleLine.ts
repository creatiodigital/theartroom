import type { GuideArticleMeta } from '@/content/guide/types'

/** The words under an article's title and on its card: "6 steps · 2 min", "Read this first · 3 min". */
export function articleLine(article: GuideArticleMeta, steps: number): string {
  const what = article.label ?? (steps === 1 ? '1 step' : `${steps} steps`)
  return `${what} · ${article.minutes} min`
}
