import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * What an article's text holds, read from its MDX source on the server: how many steps (the "6
 * steps" under its title) and what a search should find: its titles and the controls it names. Read from the file rather than kept
 * in `meta`, so the count can never disagree with the steps. The files are traced into the
 * deployment for the guide's routes (next.config.mjs, outputFileTracingIncludes).
 */
export type GuideOutline = { steps: number; headings: string[] }

const cache = new Map<string, GuideOutline>()

export function guideOutline(slug: string): GuideOutline {
  const hit = cache.get(slug)
  if (hit) return hit
  const file = path.join(process.cwd(), 'src/content/guide', `${slug}.mdx`)
  const source = readFileSync(file, 'utf8')
  const steps = source.match(/<Step\s/g)?.length ?? 0
  const titled = [...source.matchAll(/<(?:Step|Fact)\s[^>]*?title="([^"]+)"/g)].map((m) => m[1])
  const headings = [...source.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => m[1].trim())
  // The controls an article names, always in bold (style.md): what people type into the search.
  // Body only: the `covers:` globs in `meta` hold `**` too.
  const body = source.replace(/^export const meta = \{[\s\S]*?^\}$/m, '')
  const controls = [...body.matchAll(/\*\*([^*\n]+)\*\*/g)].map((m) => m[1].trim())
  const outline = { steps, headings: [...titled, ...headings, ...controls] }
  if (process.env.NODE_ENV === 'production') cache.set(slug, outline)
  return outline
}
