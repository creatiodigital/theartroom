import { execFileSync } from 'node:child_process'

import { GUIDE_CLIPS, GUIDE_SHOTS } from '@/content/guide/shots'

import { guideProblems, pathspec, readGuideSources, type GuideSource } from './references'

/**
 * `pnpm guide:check` (docs/artist-guide/README.md "Keeping it current"; CLAUDE.md "Keep the guide
 * current"). Two lists:
 *
 * 1. Broken references (`references.ts`): exits 1. The e2e check refuses the same before a push.
 * 2. Articles that may be out of date: their `covers` files changed in commits after their
 *    `reviewed` date, or have changes not committed yet. A warning, never a failure (the pre-push
 *    hook only shows it). Each with its shots and clip, to take again if their screen changed.
 *
 * Read-only: runs git, writes nothing.
 */

const git = (args: string[]) => execFileSync('git', args, { encoding: 'utf8' })

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
const shown = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`))

/** Commits per file after the article's reviewed day (the day itself counts as reviewed). */
function changedSince(article: GuideSource): Map<string, number> {
  const counts = new Map<string, number>()
  if (article.covers.length === 0) return counts
  const log = git([
    'log',
    '--no-merges',
    `--since=${article.reviewed} 23:59:59`,
    '--format=%x00',
    '--name-only',
    '--',
    ...article.covers.map(pathspec),
  ])
  for (const commit of log.split('\0').slice(1)) {
    for (const file of new Set(commit.split('\n').filter(Boolean))) {
      counts.set(file, (counts.get(file) ?? 0) + 1)
    }
  }
  return counts
}

/** Files with changes not committed yet; they count only for an article reviewed before today. */
function uncommitted(article: GuideSource): string[] {
  if (article.covers.length === 0 || article.reviewed >= today()) return []
  const status = git([
    'status',
    '--porcelain',
    '--untracked-files=all',
    '--',
    ...article.covers.map(pathspec),
  ])
  return status
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^.* -> /, ''))
}

function main() {
  const problems = guideProblems()
  console.log('Guide check\n')
  if (problems.length) {
    console.log(`Broken (${problems.length}): fix before you push.`)
    for (const p of problems) console.log(`  - ${p}`)
  } else {
    console.log('References: every picture, clip, Help link and covers path is there.')
  }

  const stale = readGuideSources()
    .map((article) => {
      const committed = changedSince(article)
      const open = uncommitted(article)
      const files = new Set([...committed.keys(), ...open])
      return { article, committed, open, files }
    })
    .filter((a) => a.files.size > 0)

  console.log('')
  if (stale.length === 0) {
    console.log('Every article is current: nothing it covers changed after its reviewed date.')
  } else {
    console.log(
      `May be out of date (${stale.length}): their code changed after their reviewed date.`,
    )
    for (const { article, committed, open, files } of stale) {
      console.log(
        `\n  ${article.title} (src/content/guide/${article.slug}.mdx, reviewed ${shown(article.reviewed)})`,
      )
      for (const file of [...files].sort()) {
        const times = committed.get(file) ?? 0
        const parts = [
          times ? `${times} commit${times === 1 ? '' : 's'}` : '',
          open.includes(file) ? 'not committed' : '',
        ].filter(Boolean)
        console.log(`    ${file}: ${parts.join(', ')}`)
      }
      const shots = article.shots.filter((id) => id in GUIDE_SHOTS)
      const clips = article.clips.filter((id) => id in GUIDE_CLIPS)
      if (shots.length) console.log(`    Shots: ${shots.join(' ')}`)
      if (clips.length) console.log(`    Clip: ${clips.join(' ')}`)
    }
    console.log(
      '\nCheck each against the app; update what changed and set reviewed: to today. A changed' +
        ' screen: pnpm guide:shots <ids>; a changed movement: pnpm guide:clips <id>.' +
        ' (CLAUDE.md "Keep the guide current".)',
    )
  }

  process.exitCode = problems.length ? 1 : 0
}

main()
