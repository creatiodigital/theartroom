// `pnpm guide:shots [ids…]` / `pnpm guide:clips [ids…]`: the guide's pictures, all or the ids given
// (src/content/guide/shots.ts), on the real GPU (playwright.guide.config.ts). Stop `pnpm dev`
// first: the run starts its own dev server.
import { spawnSync } from 'node:child_process'

const [kind, ...ids] = process.argv.slice(2)
if (kind !== 'shots' && kind !== 'clips') {
  console.error('usage: node scripts/guide/run.mjs shots|clips [ids…]')
  process.exit(2)
}
const result = spawnSync(
  'npx',
  // Every `*.shots.ts` file (shotKit.ts says which takes which picture), or guide.clips.ts.
  ['playwright', 'test', '-c', 'playwright.guide.config.ts', `\\.${kind}\\.ts$`],
  { stdio: 'inherit', env: { ...process.env, GUIDE_IDS: ids.join(',') } },
)
process.exit(result.status ?? 1)
