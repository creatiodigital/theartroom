import type { ComponentType } from 'react'

import { EDITOR_TOOLS, type EditorToolId } from '@/components/editview/Menu/editorTools'

import BakingTheRoom, { meta as bakingTheRoom } from './baking-the-room.mdx'
import CreateAnExhibition, { meta as createAnExhibition } from './create-an-exhibition.mdx'
import ExhibitionSound, { meta as exhibitionSound } from './exhibition-sound.mdx'
import HangingWorks, { meta as hangingWorks } from './hanging-works-on-a-wall.mdx'
import HowItWorks, { meta as howItWorks } from './how-the-art-room-works.mdx'
import Lighting, { meta as lighting } from './lighting.mdx'
import MovingAround, { meta as movingAround } from './moving-around.mdx'
import ObjectsAndFloor, { meta as objectsAndFloor } from './objects-and-the-floor-plan.mdx'
import ReadyToPublish, { meta as readyToPublish } from './ready-to-publish.mdx'
import SellingAnOriginal, { meta as sellingAnOriginal } from './selling-an-original.mdx'
import { isClipId, isShotId } from './shots'
import TakingToProduction, {
  meta as takingToProduction,
} from './taking-an-exhibition-to-production.mdx'
import TextShapesVideoSound, {
  meta as textShapesVideoSound,
} from './text-shapes-video-and-sound.mdx'
import TheView, { meta as theView } from './the-view.mdx'
import {
  GUIDE_HELP_TOPICS,
  type GuideArticleMeta,
  type GuideGroup,
  type GuideViewer,
} from './types'
import WallsFloorFurniture, { meta as wallsFloorFurniture } from './walls-floor-and-furniture.mdx'
import WorkingForArtists, { meta as workingForArtists } from './working-for-your-artists.mdx'
import YourStudio, { meta as yourStudio } from './your-studio.mdx'

export type { GuideArticleMeta, GuideGroup, GuideViewer } from './types'

export type GuideContent = ComponentType<{ components?: Record<string, ComponentType<never>> }>

export type GuideArticle = GuideArticleMeta & {
  /** The file's name, and the page's address: /dashboard/guide/<slug>. */
  slug: string
  Content: GuideContent
}

/** The index's groups, in order (docs/artist-guide/README.md "Articles"). */
export const GUIDE_GROUPS: readonly { id: GuideGroup; title: string }[] = [
  { id: 'getting-started', title: 'Getting started' },
  { id: 'editor', title: 'In the 3D editor' },
  { id: 'finishing', title: 'Finishing and updating' },
  { id: 'gallerist', title: 'For gallerists' },
]

const GROUP_IDS = new Set<string>(GUIDE_GROUPS.map((g) => g.id))

/** An article as written, checked: a wrong group, date, shot or tool fails at once, not quietly. */
function article(slug: string, Content: GuideContent, meta: GuideArticleMeta): GuideArticle {
  const problems = [
    !meta?.title && 'title',
    !GROUP_IDS.has(meta?.group) && `group "${meta?.group}"`,
    !['all', 'gallerist'].includes(meta?.audience) && `audience "${meta?.audience}"`,
    !/^\d{4}-\d{2}-\d{2}$/.test(meta?.reviewed ?? '') && `reviewed "${meta?.reviewed}"`,
    meta?.thumb && !isShotId(meta.thumb) && `thumb "${meta.thumb}"`,
    meta?.hero?.shot && !isShotId(meta.hero.shot) && `hero shot "${meta.hero.shot}"`,
    meta?.hero?.clip && !isClipId(meta.hero.clip) && `hero clip "${meta.hero.clip}"`,
    meta?.tool && !(meta.tool in EDITOR_TOOLS) && `tool "${meta.tool}"`,
    ...Object.keys(meta?.help ?? {})
      .filter((topic) => !(GUIDE_HELP_TOPICS as readonly string[]).includes(topic))
      .map((topic) => `help topic "${topic}"`),
  ].filter(Boolean)
  if (problems.length) throw new Error(`Guide article "${slug}": bad ${problems.join(', ')}`)
  return { ...meta, slug, Content }
}

/** Every article, in the guide's order. A new MDX file is added here. */
export const GUIDE_ARTICLES: readonly GuideArticle[] = [
  article('how-the-art-room-works', HowItWorks, howItWorks),
  article('your-studio', YourStudio, yourStudio),
  article('selling-an-original', SellingAnOriginal, sellingAnOriginal),
  article('create-an-exhibition', CreateAnExhibition, createAnExhibition),
  article('moving-around', MovingAround, movingAround),
  article('hanging-works-on-a-wall', HangingWorks, hangingWorks),
  article('text-shapes-video-and-sound', TextShapesVideoSound, textShapesVideoSound),
  article('lighting', Lighting, lighting),
  article('walls-floor-and-furniture', WallsFloorFurniture, wallsFloorFurniture),
  article('objects-and-the-floor-plan', ObjectsAndFloor, objectsAndFloor),
  article('the-view', TheView, theView),
  article('exhibition-sound', ExhibitionSound, exhibitionSound),
  article('baking-the-room', BakingTheRoom, bakingTheRoom),
  article('ready-to-publish', ReadyToPublish, readyToPublish),
  article('working-for-your-artists', WorkingForArtists, workingForArtists),
  article('taking-an-exhibition-to-production', TakingToProduction, takingToProduction),
].sort((a, b) => a.order - b.order)

/** What a reader sees: artists never see the gallerist articles. */
export function guideArticlesFor(viewer: GuideViewer): GuideArticle[] {
  return GUIDE_ARTICLES.filter((a) => viewer === 'gallerist' || a.audience === 'all')
}

export function findGuideArticle(viewer: GuideViewer, slug: string): GuideArticle | null {
  return guideArticlesFor(viewer).find((a) => a.slug === slug) ?? null
}

export function guideToolOf(article: GuideArticleMeta): EditorToolId | null {
  return article.tool && article.tool in EDITOR_TOOLS ? (article.tool as EditorToolId) : null
}

/** Where the guide lives for each reader. */
export const GUIDE_BASE: Record<GuideViewer, string> = {
  artist: '/dashboard/guide',
  gallerist: '/gallerist/guide',
}
