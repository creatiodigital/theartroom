import fs from 'node:fs'
import path from 'node:path'

import { config as loadDotenv } from 'dotenv'

import { defineConfig, devices } from '@playwright/test'

/**
 * The guide's pictures: `pnpm guide:shots [ids…]` and `pnpm guide:clips [ids…]`
 * (docs/artist-guide/README.md, "Screenshots taken by a script"). Never part of `pnpm test:e2e`
 * or the pre-push hook.
 *
 * - Real GPU only: installed Chrome on the Mac's GPU (Metal), as the 3D suite; the `gpu` step stops
 *   the run before any room opens if WebGL would be software.
 * - Signs in as the Guide demo artist (`pnpm guide:seed` makes it) and opens only its exhibition.
 * - Read-only: the browser may only read (GET); every other request is refused, except signing in
 *   and the editor's own lock and presence pings (scripts/guide/runner.ts).
 * - Dev database only. On `next dev` (port 3003), because only a dev server can sign in without
 *   sending a code by email; stop `pnpm dev` first (one dev server per folder).
 */
const ROOT = __dirname
loadDotenv({ path: path.join(ROOT, '.env.local') })

// Never against production's data (same check as playwright.3d.config.ts, URLs never printed).
const prodEnvFile = path.join(ROOT, '.env.db.prod')
if (fs.existsSync(prodEnvFile)) {
  const prodUrl = fs
    .readFileSync(prodEnvFile, 'utf8')
    .split('\n')
    .find((line) => line.startsWith('POSTGRES_PRISMA_URL='))
    ?.slice('POSTGRES_PRISMA_URL='.length)
    .trim()
    .replace(/^["']|["']$/g, '')
  if (prodUrl && prodUrl === process.env.POSTGRES_PRISMA_URL) {
    throw new Error(
      '.env.local points at the PRODUCTION database. The guide pictures are taken on dev only.',
    )
  }
}

const GUIDE_PORT = 3003
const BASE_URL = `http://localhost:${GUIDE_PORT}`

const chromeOnGpu = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  // A large laptop screen, at 2× (style.md: pictures cropped to the spot, sharp on a Retina screen).
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
}

export default defineConfig({
  testDir: './scripts/guide',
  outputDir: './test-results/guide',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // The editor's first visit on a cold dev server compiles it, then loads every work and the bake.
  timeout: 300_000,
  reporter: [['list']],

  use: {
    baseURL: BASE_URL,
    actionTimeout: 20_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    { name: 'gpu', testMatch: /gpu\.setup\.ts$/, use: chromeOnGpu },
    { name: 'demo', testMatch: /demo\.setup\.ts$/, dependencies: ['gpu'], use: chromeOnGpu },
    {
      name: 'pictures',
      testMatch: /\.(shots|clips)\.ts$/,
      dependencies: ['demo'],
      use: { ...chromeOnGpu, storageState: 'playwright/.cache/guide/demo-session.json' },
    },
  ],

  webServer: {
    command: `next dev -p ${GUIDE_PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      AUTH_TRUST_HOST: 'true',
      // No mail at all, and signing in without the emailed code (honored on `next dev` only).
      SKIP_EMAILS: 'true',
      SKIP_LOGIN_EMAIL: 'true',
      SKIP_LOGIN_OTP: 'true',
    },
  },
})
