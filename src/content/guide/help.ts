import { stepAnchor } from './anchors'
import clipData from './clipData.json'
import { GUIDE_BASE, guideArticlesFor } from './index'
import shotData from './shotData.json'
import { GUIDE_CLIPS, GUIDE_SHOTS, isClipId, type GuideShotId } from './shots'
import type {
  EditorHelp,
  EditorHelpTopic,
  GuideHelpTopic,
  GuidePicture,
  GuideViewer,
} from './types'

type Picture = { width: number; height: number; v: string }
const SHOTS = shotData as Record<string, Picture | undefined>
const CLIPS = clipData as Record<string, (Picture & { seconds: number }) | undefined>

function shot(id: GuideShotId): GuidePicture | undefined {
  const facts = SHOTS[id]
  if (!facts) return undefined
  return {
    src: `/guide/shots/${id}.webp?v=${facts.v}`,
    width: facts.width,
    height: facts.height,
    alt: GUIDE_SHOTS[id].name,
  }
}

/**
 * The editor's Help (docs/artist-guide GU3), read on the server from the articles' `help` blocks:
 * for each topic, its tips, its article at the right step, and the article's clip. Small and
 * plain, so the editor's page passes it down without loading any article. Server only: it imports
 * every article (`index.ts`).
 */
export function editorHelp(viewer: GuideViewer): EditorHelp {
  const home = GUIDE_BASE[viewer]
  const topics: Partial<Record<GuideHelpTopic, EditorHelpTopic>> = {}

  for (const article of guideArticlesFor(viewer)) {
    const clipId = article.hero?.clip
    const clipFacts = clipId ? CLIPS[clipId] : undefined
    const clip =
      clipId && clipFacts && isClipId(clipId)
        ? {
            src: `/guide/clips/${clipId}.mp4?v=${clipFacts.v}`,
            poster: `/guide/clips/${clipId}.webp?v=${clipFacts.v}`,
            width: clipFacts.width,
            height: clipFacts.height,
            alt: GUIDE_CLIPS[clipId].name,
            label: GUIDE_CLIPS[clipId].name,
          }
        : undefined

    for (const [topic, entry] of Object.entries(article.help ?? {})) {
      if (!entry) continue
      if (topics[topic as GuideHelpTopic]) {
        throw new Error(`Guide: help topic "${topic}" is in two articles (${article.slug})`)
      }
      topics[topic as GuideHelpTopic] = {
        article: article.title,
        href: `${home}/${article.slug}${entry.step ? `#${stepAnchor(entry.step)}` : ''}`,
        tips: entry.tips ?? [],
        clip: entry.clip === false ? undefined : clip,
      }
    }
  }

  return {
    home,
    topics,
    firstVisit: {
      walk: shot('editor-walk'),
      hang: shot('room-hanging-walls'),
      draft: shot('room-draft'),
    },
  }
}
