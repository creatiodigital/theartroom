import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { stepAnchor } from '@/content/guide/anchors'
import { GUIDE_CLIPS, GUIDE_SHOTS } from '@/content/guide/shots'
import { GUIDE_HELP_TOPICS } from '@/content/guide/types'

/**
 * The guide's references, read from its files (docs/artist-guide/README.md "Keeping it current"):
 * what each article uses and describes, and what is broken. Plain Node, no MDX loaded: `pnpm
 * guide:check` reads it, and the pre-push hook stops a push it finds broken. Run from the
 * repository's root.
 *
 * Loading an article already refuses a wrong group, date or help topic and an unknown shot, clip
 * or tool (`src/content/guide/index.ts`, `blocks.tsx`), so the build fails on those; tools aren't
 * read here (their icons don't load outside the app). What would break quietly is: a picture
 * never taken (a gray box) or whose file is gone, a Help link to a step the article doesn't have, a
 * `covers` path that matches nothing (so `guide:check` watches nothing), an article not registered.
 */

const GUIDE_DIR = 'src/content/guide'

export type GuideSource = {
  slug: string
  title: string
  /** YYYY-MM-DD: when the article was last checked against the app. */
  reviewed: string
  /** The code it describes, as git globs. */
  covers: string[]
  /** Every shot it shows: its thumbnail, its hero, its steps' and facts' pictures. */
  shots: string[]
  clips: string[]
  /** Its steps' and facts' titles, in order: the anchors Help links to. */
  steps: string[]
  /** Its Help topics, each with the step its **?** opens (null: the article's top). */
  help: { topic: string; step: string | null }[]
}

type Meta = {
  title?: string
  reviewed?: string
  covers?: string[]
  thumb?: string
  hero?: { shot?: string; clip?: string }
  help?: Record<string, { step?: string } | undefined>
}

const attrs = (tag: string) =>
  Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]))

/** One article, from its file. Its `meta` is a plain object literal, read as such. */
export function readGuideSource(file: string): GuideSource {
  const source = fs.readFileSync(file, 'utf8')
  const slug = path.basename(file, '.mdx')
  const block = source.match(/^export const meta = (\{[\s\S]*?^\})$/m)
  if (!block) throw new Error(`${slug}.mdx: no "export const meta = { … }" block`)
  const meta = new Function(`return (${block[1]})`)() as Meta
  const body = source.slice((block.index ?? 0) + block[0].length)

  const tags = [...body.matchAll(/<(Step|Fact|Shot|Clip)\s([^>]*)>/g)].map((m) => ({
    name: m[1],
    ...attrs(m[2]),
  })) as { name: string; title?: string; shot?: string; id?: string }[]

  const shots = [
    meta.thumb,
    meta.hero?.shot,
    ...tags.filter((t) => t.name !== 'Clip').map((t) => (t.name === 'Shot' ? t.id : t.shot)),
  ].filter((id): id is string => !!id)

  return {
    slug,
    title: meta.title ?? slug,
    reviewed: meta.reviewed ?? '',
    covers: meta.covers ?? [],
    shots: [...new Set(shots)],
    clips: [
      ...new Set(
        [meta.hero?.clip, ...tags.filter((t) => t.name === 'Clip').map((t) => t.id)].filter(
          (id): id is string => !!id,
        ),
      ),
    ],
    steps: tags
      .filter((t) => (t.name === 'Step' || t.name === 'Fact') && t.title)
      .map((t) => t.title as string),
    help: Object.entries(meta.help ?? {}).map(([topic, entry]) => ({
      topic,
      step: entry?.step ?? null,
    })),
  }
}

/** Every article, by file name. */
export function readGuideSources(): GuideSource[] {
  return fs
    .readdirSync(GUIDE_DIR)
    .filter((f) => f.endsWith('.mdx'))
    .sort()
    .map((f) => readGuideSource(path.join(GUIDE_DIR, f)))
}

/** Git's own glob, so `**` means what it says in `covers`. */
export const pathspec = (glob: string) => `:(glob)${glob}`

/** The files a `covers` glob matches, committed or not (a new file counts before its commit). */
function filesMatching(glob: string): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '--', pathspec(glob)],
    { encoding: 'utf8' },
  )
  return out.split('\n').filter(Boolean)
}

const readJson = (file: string) =>
  JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>

const waits = (entry: object) => 'waits' in entry

const isDate = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`))

/** Everything broken in the guide's references, as lines to read; none when all is well. */
export function guideProblems(today = new Date().toISOString().slice(0, 10)): string[] {
  const problems: string[] = []
  const sources = readGuideSources()
  const index = fs.readFileSync(path.join(GUIDE_DIR, 'index.ts'), 'utf8')
  const topics = new Map<string, string>()

  for (const s of sources) {
    const at = `${GUIDE_DIR}/${s.slug}.mdx`
    if (!index.includes(`article('${s.slug}',`)) {
      problems.push(`${at}: not registered in ${GUIDE_DIR}/index.ts, so no one sees it`)
    }
    if (!isDate(s.reviewed)) problems.push(`${at}: reviewed "${s.reviewed}" isn't a date`)
    else if (s.reviewed > today) problems.push(`${at}: reviewed ${s.reviewed} is in the future`)

    for (const id of s.shots) {
      if (!(id in GUIDE_SHOTS)) problems.push(`${at}: shot "${id}" isn't in shots.ts`)
    }
    for (const id of s.clips) {
      if (!(id in GUIDE_CLIPS)) problems.push(`${at}: clip "${id}" isn't in shots.ts`)
    }

    const anchors = new Set(s.steps.map(stepAnchor))
    for (const { topic, step } of s.help) {
      if (!(GUIDE_HELP_TOPICS as readonly string[]).includes(topic)) {
        problems.push(`${at}: help topic "${topic}" isn't an editor panel`)
      }
      const other = topics.get(topic)
      if (other) problems.push(`${at}: help topic "${topic}" is also in ${other}.mdx`)
      topics.set(topic, s.slug)
      if (step !== null && !anchors.has(stepAnchor(step))) {
        problems.push(`${at}: help "${topic}" links to the step "${step}", which it doesn't have`)
      }
    }

    if (s.covers.length === 0) problems.push(`${at}: covers lists no files`)
    for (const glob of s.covers) {
      if (filesMatching(glob).length === 0) problems.push(`${at}: covers "${glob}" matches no file`)
    }
  }

  // The pictures: every shot and clip is taken, unless shots.ts says why it waits; no leftovers.
  const pictures = [
    {
      kind: 'shot',
      list: GUIDE_SHOTS as Record<string, object>,
      data: readJson(path.join(GUIDE_DIR, 'shotData.json')),
      dir: 'public/guide/shots',
      files: (id: string) => [`${id}.webp`],
      command: 'pnpm guide:shots',
    },
    {
      kind: 'clip',
      list: GUIDE_CLIPS as Record<string, object>,
      data: readJson(path.join(GUIDE_DIR, 'clipData.json')),
      dir: 'public/guide/clips',
      files: (id: string) => [`${id}.mp4`, `${id}.webp`],
      command: 'pnpm guide:clips',
    },
  ]
  for (const p of pictures) {
    for (const [id, entry] of Object.entries(p.list)) {
      if (waits(entry)) continue
      if (!p.data[id]) {
        problems.push(
          `${p.kind} "${id}" isn't taken: run \`${p.command} ${id}\`, or say why it waits in shots.ts`,
        )
        continue
      }
      for (const file of p.files(id)) {
        if (!fs.existsSync(path.join(p.dir, file))) {
          problems.push(`${p.kind} "${id}": ${p.dir}/${file} is missing`)
        }
      }
    }
    for (const id of Object.keys(p.data)) {
      if (!(id in p.list)) problems.push(`${p.kind} "${id}" is in its JSON but not in shots.ts`)
    }
    for (const file of fs.existsSync(p.dir) ? fs.readdirSync(p.dir) : []) {
      const id = file.replace(/\.(webp|mp4)$/, '')
      if (!(id in p.list)) problems.push(`${p.dir}/${file} isn't in shots.ts`)
    }
  }

  return problems
}
