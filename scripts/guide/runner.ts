import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import bcrypt from 'bcryptjs'
import sharp from 'sharp'

import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'

import prisma from '@/lib/prisma'

import { DEMO, DEMO_GALLERIST, type DemoAccount } from './demo'

/**
 * What `pnpm guide:shots` and `pnpm guide:clips` share (playwright.guide.config.ts): the Guide
 * demo (made by `pnpm guide:seed`), signing in as its artist, a clean page (no cookie banner, no
 * dev badge), the read-only rule, and saving a picture with its markers.
 */

const ROOT = path.join(__dirname, '..', '..')
export const SHOTS_DIR = path.join(ROOT, 'public', 'guide', 'shots')
export const SHOT_DATA_FILE = path.join(ROOT, 'src', 'content', 'guide', 'shotData.json')
/**
 * The demo artist's session (demo.setup.ts; playwright.guide.config.ts reads it), kept between
 * runs in an ignored folder: Playwright empties test-results/guide at the start of each run.
 */
export const DEMO_SESSION = path.join(ROOT, 'playwright', '.cache', 'guide', 'demo-session.json')
/** The demo gallerist's (gallerist.shots.ts). */
export const GALLERIST_SESSION = path.join(
  ROOT,
  'playwright',
  '.cache',
  'guide',
  'gallerist-session.json',
)

// ── The demo ─────────────────────────────────────────────────────────────────

export type Demo = { exhibitionId: string; editPath: string; settledAt: string }

/** The demo exhibition, or a clear error when `pnpm guide:seed` hasn't made it. */
export async function demo(): Promise<Demo> {
  const exhibition = await prisma.exhibition.findFirst({
    where: { user: { handler: DEMO.handler } },
    select: { id: true, url: true, bake: true },
  })
  if (!exhibition) {
    throw new Error(
      'No Guide demo on this database: run `pnpm guide:seed <handler>/<exhibition-url>` first.',
    )
  }
  if (!exhibition.bake) {
    throw new Error('The Guide demo has no bake: it needs one before its pictures are taken.')
  }
  return {
    exhibitionId: exhibition.id,
    editPath: `/exhibitions/${DEMO.handler}/${exhibition.url}/edit`,
    settledAt: await demoState(exhibition.id),
  }
}

/**
 * The demo's last write, everywhere a shot could change it: the exhibition, its placements and its
 * works. Taken before and after a run; any difference means something was saved.
 */
export async function demoState(exhibitionId: string): Promise<string> {
  const [exhibition, placed, works] = await Promise.all([
    prisma.exhibition.findUniqueOrThrow({
      where: { id: exhibitionId },
      select: { updatedAt: true },
    }),
    prisma.exhibitionArtwork.aggregate({ where: { exhibitionId }, _max: { updatedAt: true } }),
    prisma.artwork.aggregate({
      where: { user: { handler: DEMO.handler } },
      _max: { updatedAt: true },
    }),
  ])
  return [exhibition.updatedAt, placed._max.updatedAt, works._max.updatedAt]
    .map((d) => d?.toISOString() ?? '-')
    .join(' ')
}

// ── The page ─────────────────────────────────────────────────────────────────

/**
 * Non-GET requests the pictures need: signing in, the editor's own lock and presence pings, the
 * demo gallerist's View as (a cookie, and a line in the dev audit log), and the server actions the
 * studio pages read their data with. Everything else is refused, and each run checks the demo is
 * unchanged afterwards (`demoState`).
 */
function allowedWrite(url: URL, headers: Record<string, string>): boolean {
  if (url.pathname.startsWith('/api/auth/')) return true
  if (url.pathname === '/api/locks' || url.pathname === '/api/presence') return true
  if (url.pathname === '/api/admin/impersonation') return true
  return 'next-action' in headers
}

/** No cookie banner (a choice is already made), counted as internal traffic, no dev badge. */
export async function prepareContext(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.localStorage.setItem(
      'cookie-consent',
      JSON.stringify({ analytics: false, timestamp: new Date().toISOString() }),
    )
    window.localStorage.setItem('ar-internal', '1')
    // The editor's first-visit card (GU3) stays out of the pictures; a shot of it removes this.
    window.localStorage.setItem('tar.guide.editorIntroSeen', '1')
    const hide = () => {
      const style = document.createElement('style')
      style.textContent = 'nextjs-portal { display: none !important; }'
      document.head.appendChild(style)
    }
    if (document.head) hide()
    else document.addEventListener('DOMContentLoaded', hide)
  })
  await context.route('**/*', (route) => {
    const request = route.request()
    const method = request.method()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue()
    if (allowedWrite(new URL(request.url()), request.headers())) return route.continue()
    return route.abort('blockedbyclient')
  })
}

/**
 * The demo gallerist, active and managing the demo artist (articles 12 and 13): made, or put back
 * as it was, before each sign-in as them. Dev database only, like the rest of the runner.
 */
export async function ensureDemoGallerist(): Promise<void> {
  const now = new Date()
  const gallerist = await prisma.user.upsert({
    where: { handler: DEMO_GALLERIST.handler },
    create: {
      handler: DEMO_GALLERIST.handler,
      name: DEMO_GALLERIST.name,
      lastName: DEMO_GALLERIST.lastName,
      email: DEMO_GALLERIST.email,
      biography: '',
      userType: 'artist',
      galleristStatus: 'active',
      galleristSince: now,
      galleristStatusAt: now,
    },
    update: {
      name: DEMO_GALLERIST.name,
      lastName: DEMO_GALLERIST.lastName,
      galleristStatus: 'active',
      galleristCutEnabled: false,
    },
    select: { id: true },
  })
  const artist = await prisma.user.findUniqueOrThrow({
    where: { handler: DEMO.handler },
    select: { managedById: true },
  })
  if (artist.managedById !== gallerist.id) {
    await prisma.user.update({
      where: { handler: DEMO.handler },
      data: { managedById: gallerist.id, managedSince: now },
    })
  }
}

/**
 * Frees what the demo artist still holds from earlier pictures (the editor's lock lasts 10 minutes
 * after its last ping), so the gallerist's pages don't show "Guide is editing". Dev database only.
 */
export async function releaseDemoLocks(): Promise<void> {
  const artist = await prisma.user.findUniqueOrThrow({
    where: { handler: DEMO.handler },
    select: { id: true },
  })
  await prisma.editLock.deleteMany({ where: { holderId: artist.id } })
}

/**
 * Signs in as a demo account through the real sign-in page. The account has no usable password
 * between runs: each run sets a fresh random one first (dev database only).
 */
export async function signInAs(page: Page, account: DemoAccount = DEMO): Promise<void> {
  const password = randomBytes(18).toString('base64url')
  await prisma.user.update({
    where: { handler: account.handler },
    data: { password: await bcrypt.hash(password, 10), mustChangePassword: false },
  })
  await page.goto('/dashboard/login')
  await page.locator('#email').fill(account.email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /^continue$/i }).click()
  await page.waitForURL(/\/(dashboard|gallerist)(?!\/login)(\/|$)/, { timeout: 30_000 })
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes('session-token')),
    )
    .toBe(true)
}

/**
 * Signs in as a demo account, or reuses its last session while it's still signed in: sign-in is
 * limited to 8 every 15 minutes per email, and a run of a few pictures shouldn't spend one each time.
 * The session is saved to `file` right after signing in (before any View as).
 */
export async function signInOnce(page: Page, account: DemoAccount, file: string): Promise<void> {
  if (fs.existsSync(file)) {
    const { cookies } = JSON.parse(fs.readFileSync(file, 'utf8'))
    await page.context().addCookies(cookies)
    await page.goto('/dashboard')
    if (!new URL(page.url()).pathname.startsWith('/dashboard/login')) return
    await page.context().clearCookies()
  }
  await signInAs(page, account)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.context().storageState({ path: file })
}

// ── Saving a picture ─────────────────────────────────────────────────────────

/**
 * With `GUIDE_PEEK=1`, the whole screen at this moment, saved under test-results/guide/peek/ (for
 * choosing a shot's crop; never part of the guide).
 */
export async function peek(page: Page, name: string): Promise<void> {
  if (!process.env.GUIDE_PEEK) return
  const dir = path.join(ROOT, 'test-results', 'guide', 'peek')
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, `${name}.png`) })
}

export type Box = { x: number; y: number; width: number; height: number }
const MAX_SHOT_WIDTH = 1760
export type ShotData = {
  /** The picture's own pixels. */
  width: number
  height: number
  /** Changes with the picture: the page asks for `?v=` so a re-shoot is never served stale. */
  v: string
  /** Numbered markers, in % of the picture (style.md: at most 3). */
  markers: { x: number; y: number }[]
}

/**
 * A marker on its control, or beside it (`side`, `gap` CSS px from its edge) where a marker on top
 * would hide what it points at: a link's words, a small icon, a switch's state.
 */
export type Marker =
  | Locator
  | Box
  | { on: Locator | Box; side: 'left' | 'right' | 'above' | 'below'; gap?: number }

async function markerPoint(marker: Marker): Promise<{ x: number; y: number }> {
  const beside = 'on' in marker ? marker : null
  const box = await boxOf(beside ? beside.on : (marker as Locator | Box))
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  if (!beside) return center
  const gap = beside.gap ?? 14
  switch (beside.side) {
    case 'left':
      return { x: box.x - gap, y: center.y }
    case 'right':
      return { x: box.x + box.width + gap, y: center.y }
    case 'above':
      return { x: center.x, y: box.y - gap }
    case 'below':
      return { x: center.x, y: box.y + box.height + gap }
  }
}

async function boxOf(target: Locator | Box): Promise<Box> {
  if (!('boundingBox' in target)) return target
  const box = await target.boundingBox()
  if (!box) throw new Error(`Guide shot: ${target} is not on screen`)
  return box
}

/** The area around `area`, `pad` CSS px wider each side, kept inside the viewport. */
function padded(page: Page, area: Box, pad: number): Box {
  const view = page.viewportSize()!
  const x = Math.max(0, Math.floor(area.x - pad))
  const y = Math.max(0, Math.floor(area.y - pad))
  return {
    x,
    y,
    width: Math.min(view.width, Math.ceil(area.x + area.width + pad)) - x,
    height: Math.min(view.height, Math.ceil(area.y + area.height + pad)) - y,
  }
}

/**
 * Saves `public/guide/shots/<id>.webp` (at the context's 2×) and its entry in `shotData.json`:
 * size, version and the markers' centers, measured on the page itself, so they sit on the right
 * control after every re-shoot.
 */
export async function saveShot(
  page: Page,
  id: string,
  { area, pad = 0, markers = [] }: { area?: Locator | Box; pad?: number; markers?: Marker[] } = {},
): Promise<void> {
  if (markers.length > 3) throw new Error(`Guide shot ${id}: at most 3 markers (style.md)`)
  const view = page.viewportSize()!
  const clip = area
    ? padded(page, await boxOf(area), pad)
    : { x: 0, y: 0, width: view.width, height: view.height }
  const points = []
  for (const marker of markers) {
    const point = await markerPoint(marker)
    const x = ((point.x - clip.x) / clip.width) * 100
    const y = ((point.y - clip.y) / clip.height) * 100
    if (x < 0 || x > 100 || y < 0 || y > 100) {
      throw new Error(`Guide shot ${id}: marker ${points.length + 1} falls outside the picture`)
    }
    points.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
  }
  const png = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' })
  // Twice the widest place a picture takes in the guide (an article's full width): sharp on a
  // Retina screen, no heavier than needed.
  const { data: webp, info } = await sharp(png)
    .resize({ width: MAX_SHOT_WIDTH, withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer({ resolveWithObject: true })
  fs.mkdirSync(SHOTS_DIR, { recursive: true })
  fs.writeFileSync(path.join(SHOTS_DIR, `${id}.webp`), webp)
  writeShotData(id, {
    width: info.width,
    height: info.height,
    v: createHash('sha256').update(webp).digest('hex').slice(0, 8),
    markers: points,
  })
}

function writeShotData(id: string, entry: ShotData): void {
  const all: Record<string, ShotData> = fs.existsSync(SHOT_DATA_FILE)
    ? JSON.parse(fs.readFileSync(SHOT_DATA_FILE, 'utf8'))
    : {}
  all[id] = entry
  const sorted = Object.fromEntries(
    Object.keys(all)
      .sort()
      .map((k) => [k, all[k]]),
  )
  fs.writeFileSync(SHOT_DATA_FILE, `${JSON.stringify(sorted, null, 2)}\n`)
}
