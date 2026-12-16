import { expect, test, type Locator, type Page } from '@playwright/test'

import { GUIDE_SHOTS, type GuideShotId } from '@/content/guide/shots'

import { demo, demoState, prepareContext, type Box, type Demo } from './runner'

/**
 * What the `*.shots.ts` files share (`pnpm guide:shots`): which file drives which picture, the
 * hooks every file runs (the demo, a clean page, the demo checked unchanged after each test), and
 * the editor helpers.
 */

const only = process.env.GUIDE_IDS?.split(',').filter(Boolean)
export const wanted = (id: GuideShotId) => !only || only.includes(id)
export const anyWanted = (ids: GuideShotId[]) => ids.some(wanted)

/**
 * Every picture in shots.ts, by the file that takes it. A picture that waits for something the
 * demo doesn't have (`waits` in shots.ts) has none, and keeps its gray space.
 */
export const DRIVEN = {
  'guide.shots.ts': [
    'studio-artworks',
    'home-mark-ready',
    'room-draft',
    'editor-room',
    'editor-walk',
    'editor-look',
    'editor-toolbar',
    'editor-exit',
    'toolbar-hanging',
    'room-hanging-walls',
    'bake-panel',
    'bake-out-of-date',
    'wall-helpers',
    'wall-size',
    'wall-save',
    'wall-media-library',
    'room-baked',
    'bake-review',
    'bake-running',
  ],
  'studio.shots.ts': [
    'studio-menu',
    'studio-home',
    'studio-profile',
    'studio-pickup-address',
    'artwork-sell-original',
    'original-price',
    'original-photos',
    'original-send',
    'original-sent-back',
    'original-available',
    'studio-sales',
    'home-new-exhibition',
    'new-exhibition-dialog',
    'exhibition-settings',
    'exhibition-languages',
    'artwork-add-object',
    'mark-ready-dialog',
    'home-ready',
    'home-live-pending',
  ],
  'editor.shots.ts': [
    'wall-add-bar',
    'wall-text',
    'wall-text-look',
    'wall-video',
    'wall-sound',
    'wall-groups',
    'lighting-panel',
    'lighting-all-lamps',
    'lighting-each-lamp',
    'lighting-ceiling',
    'lighting-window',
    'lighting-save',
    'walls-panel',
    'windows-panel',
    'floor-panel',
    'benches-panel',
    'panels-panel',
    'floor-view',
    'floor-pedestal',
    'floor-save',
    'view-panel',
    'sound-upload',
    'sound-settings',
    'sound-credit',
    'sound-panel',
  ],
  'gallerist.shots.ts': [
    'gallerist-artists',
    'studio-viewing-as',
    'gallerist-permissions',
    'editor-locked',
    'gallerist-exhibitions',
    'gallerist-exhibition-status',
    'gallerist-mark-ready',
  ],
} as const satisfies Record<string, readonly GuideShotId[]>

/**
 * The hooks every shots file runs. Returns the demo, read once the file's tests start.
 */
export function withDemo(): () => Demo {
  let d: Demo
  test.beforeAll(async () => {
    const driven = new Set<string>(Object.values(DRIVEN).flat())
    const missing = (Object.keys(GUIDE_SHOTS) as GuideShotId[]).filter(
      (id) => !driven.has(id) && !('waits' in GUIDE_SHOTS[id]),
    )
    expect(missing, 'shots.ts ids with no driver (shotKit.ts DRIVEN)').toEqual([])
    d = await demo()
  })
  test.beforeEach(async ({ context }) => {
    await prepareContext(context)
  })
  test.afterEach(async () => {
    expect(await demoState(d.exhibitionId), 'a picture changed the demo: re-run guide:seed').toBe(
      d.settledAt,
    )
  })
  return () => d
}

/** The room without the toolbar, the title pill and the hints: the same on the editor and visit pages. */
export const ROOM: Box = { x: 120, y: 80, width: 1320, height: 620 }

export const tools = (page: Page) => page.getByRole('navigation', { name: 'Editor tools' })

/** The mouse where it shows nothing (no hover, no walk target). */
export const rest = (page: Page) => page.mouse.move(720, 30)

export async function settle(page: Page, ms = 1200) {
  await page.waitForTimeout(ms)
}

/** Opens the demo in the editor and waits for its room. */
export async function openEditor(page: Page, d: Demo) {
  await page.goto(d.editPath)
  await tools(page).getByRole('button', { name: 'Hanging' }).waitFor({ timeout: 240_000 })
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await page.waitForTimeout(4000)
  await rest(page)
}

/** A panel of the 3D editor, by its title (ToolPanel's `<aside>`). */
export const toolPanel = (page: Page, title: string) =>
  page.getByRole('complementary', { name: title })

/** The smallest box around every box given. */
export async function around(...targets: Locator[]): Promise<Box> {
  const boxes = await Promise.all(targets.map((t) => t.boundingBox()))
  if (boxes.some((b) => !b)) throw new Error('Guide shot: a target is not on screen')
  const all = boxes as Box[]
  const x = Math.min(...all.map((b) => b.x))
  const y = Math.min(...all.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...all.map((b) => b.x + b.width)) - x,
    height: Math.max(...all.map((b) => b.y + b.height)) - y,
  }
}

/** A tool panel down to its last control, without the empty space under it (`pad` below). */
export async function panelArea(panel: Locator, pad = 10): Promise<Box> {
  const box = await panel.boundingBox()
  if (!box) throw new Error('Guide shot: the panel is not on screen')
  // ToolPanel: header, then the body that holds the controls (and scrolls when they're many).
  const bottom = await panel.evaluate((el) => {
    const body = el.children[1]
    const last = Math.max(...[...body.children].map((c) => c.getBoundingClientRect().bottom))
    return Math.min(body.getBoundingClientRect().bottom, last)
  })
  return { ...box, height: Math.min(box.height, bottom + pad - box.y) }
}
