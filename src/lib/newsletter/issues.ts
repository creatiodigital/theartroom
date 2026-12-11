import { randomUUID } from 'node:crypto'

import type { Prisma } from '@/generated/prisma/client'
import { EMAIL_BRAND } from '@/lib/emails/brand'
import { renderIssueEmail } from '@/lib/emails/newsletterIssue'
import prisma from '@/lib/prisma'
import { deleteFromR2 } from '@/lib/r2'
import { slugify } from '@/utils/slugify'

import {
  MAX_WORKS,
  isStartedFrom,
  storedBlocks,
  type NewsletterBlock,
  type StartedFrom,
} from './blocks'
import { pickableContent, resolveBlocks } from './issueContent'

/** The newsletter's issues (docs/newsletter N5): drafts, their preview, and their addresses. */

const blockId = () => randomUUID().slice(0, 8)
const json = (blocks: NewsletterBlock[]) => blocks as unknown as Prisma.InputJsonValue
const draftSlug = () => `draft-${randomUUID()}`

/** /newsletter/confirm and /newsletter/unsubscribe are pages of their own. */
const RESERVED = new Set(['confirm', 'unsubscribe'])

/** A sent issue's address, from its subject: "new-exhibition-the-memory-of-forms". */
export async function freeSlug(subject: string, issueId: string): Promise<string> {
  const words = slugify(subject)
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '')
  const base = !words || words.startsWith('draft-') || RESERVED.has(words) ? `news-${words}` : words
  const start = base.replace(/-+$/, '')
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? start : `${start}-${n}`
    const taken = await prisma.newsletterIssue.findUnique({ where: { slug }, select: { id: true } })
    if (!taken || taken.id === issueId) return slug
  }
}

const text = (): NewsletterBlock => ({ id: blockId(), type: 'text', html: '<p></p>' })

/** What an issue starts with: prefilled from the exhibition or the artist picked (N5). */
async function firstDraft(
  from: StartedFrom,
  pickedId: string,
): Promise<{ subject: string; preheader: string; blocks: NewsletterBlock[] } | null> {
  if (from === 'blank') return { subject: '', preheader: '', blocks: [text()] }

  const { exhibitions, artists } = await pickableContent()
  const exhibition = exhibitions.find((e) =>
    from === 'exhibition' ? e.id === pickedId : e.artistId === pickedId,
  )
  const artist = artists.find((a) =>
    from === 'artist' ? a.id === pickedId : a.id === exhibition?.artistId,
  )
  if (from === 'exhibition' ? !exhibition : !artist) return null

  const show: NewsletterBlock[] = exhibition
    ? [{ id: blockId(), type: 'exhibition', exhibitionId: exhibition.id }]
    : []
  const works: NewsletterBlock[] = exhibition?.works.length
    ? [
        {
          id: blockId(),
          type: 'works',
          exhibitionId: exhibition.id,
          artworkIds: exhibition.works.slice(0, MAX_WORKS).map((work) => work.id),
        },
      ]
    : []
  const person: NewsletterBlock[] = artist
    ? [{ id: blockId(), type: 'artist', artistId: artist.id }]
    : []

  if (from === 'artist') {
    return {
      subject: `New artist: ${artist?.name ?? ''}`,
      preheader: '',
      blocks: [...person, text(), ...show, ...works],
    }
  }
  const open3d = await prisma.exhibition.findUnique({
    where: { id: pickedId },
    select: { spacePublished: true },
  })
  return {
    subject: `New exhibition: ${exhibition?.title ?? ''}`,
    preheader: `${exhibition?.artist ?? ''}${open3d?.spacePublished ? ', now open in 3D.' : ''}`,
    blocks: [...show, text(), ...works, ...person],
  }
}

/** A new draft; its id, or null when what it starts from isn't public (any more). */
export async function createIssue(
  startedFrom: StartedFrom,
  pickedId: string,
  createdBy: string,
): Promise<string | null> {
  const draft = await firstDraft(startedFrom, pickedId)
  if (!draft) return null
  const { id } = await prisma.newsletterIssue.create({
    data: {
      slug: draftSlug(),
      subject: draft.subject,
      preheader: draft.preheader,
      blocks: json(draft.blocks),
      startedFrom,
      createdBy,
    },
    select: { id: true },
  })
  return id
}

/** Duplicate: the same issue as a new draft, reading the site again. */
export async function duplicateIssue(id: string, createdBy: string): Promise<string | null> {
  const issue = await prisma.newsletterIssue.findUnique({ where: { id } })
  if (!issue) return null
  const blocks = storedBlocks(issue.blocks).map((block): NewsletterBlock => {
    const copy: NewsletterBlock = { ...block, id: blockId() }
    if ('sent' in copy) delete copy.sent
    return copy
  })
  const draft = await prisma.newsletterIssue.create({
    data: {
      slug: draftSlug(),
      subject: issue.subject,
      preheader: issue.preheader,
      blocks: json(blocks),
      startedFrom: issue.startedFrom,
      createdBy,
    },
    select: { id: true },
  })
  return draft.id
}

const picturesOf = (blocks: NewsletterBlock[]) =>
  blocks.flatMap((block) => (block.type === 'image' && block.url ? [block.url] : []))

/** An uploaded picture no issue uses any more leaves the storage (a duplicate shares its original's). */
async function dropUnusedPictures(urls: string[]): Promise<void> {
  for (const url of new Set(urls)) {
    const issues = await prisma.newsletterIssue.findMany({ select: { blocks: true } })
    const used = issues.some((issue) => picturesOf(storedBlocks(issue.blocks)).includes(url))
    if (!used) await deleteFromR2(url).catch(() => {})
  }
}

/** A draft's save. Null when it isn't a draft any more (sent from another tab) or is gone. */
export async function saveDraft(
  id: string,
  content: { subject: string; preheader: string; blocks: NewsletterBlock[] },
): Promise<{ savedAt: string } | null> {
  const before = await prisma.newsletterIssue.findFirst({
    where: { id, status: 'draft' },
    select: { blocks: true },
  })
  if (!before) return null
  const { count } = await prisma.newsletterIssue.updateMany({
    where: { id, status: 'draft' },
    data: { ...content, blocks: json(content.blocks) },
  })
  if (count !== 1) return null
  const kept = new Set(picturesOf(content.blocks))
  const gone = picturesOf(storedBlocks(before.blocks)).filter((url) => !kept.has(url))
  if (gone.length) await dropUnusedPictures(gone)
  return { savedAt: new Date().toISOString() }
}

/** Delete a draft for good. False when it isn't one (a sent issue stays). */
export async function deleteDraft(id: string): Promise<boolean> {
  const draft = await prisma.newsletterIssue.findFirst({
    where: { id, status: 'draft' },
    select: { blocks: true },
  })
  if (!draft) return false
  const { count } = await prisma.newsletterIssue.deleteMany({ where: { id, status: 'draft' } })
  if (count === 1) await dropUnusedPictures(picturesOf(storedBlocks(draft.blocks)))
  return count === 1
}

/** The issue as its email, with links that go nowhere: the editor's preview. */
export async function previewHtml(issue: {
  subject: string
  preheader: string
  startedFrom: string
  blocks: NewsletterBlock[]
}): Promise<string> {
  const { html } = renderIssueEmail({
    subject: issue.subject,
    preheader: issue.preheader,
    blocks: await resolveBlocks(issue.blocks),
    startedFrom: isStartedFrom(issue.startedFrom) ? issue.startedFrom : 'blank',
    unsubscribeUrl: '#',
    browserUrl: '#',
  })
  // Its own pictures from this site, wherever this site runs (the emails name the public one).
  return html.split(EMAIL_BRAND.siteUrl).join('')
}
