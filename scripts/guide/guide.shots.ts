import { expect, test, type Page } from '@playwright/test'

import { GUIDE_SHOTS, type GuideShotId } from '@/content/guide/shots'

import { demo, demoState, peek, prepareContext, saveShot, type Box, type Demo } from './runner'

/**
 * `pnpm guide:shots [ids…]`: every picture in `src/content/guide/shots.ts`, taken from the Guide
 * demo (playwright.guide.config.ts). Grouped by where they are taken, so the editor loads once per
 * group. Each driver only looks: nothing is ever saved (the runner refuses writes, and the demo is
 * checked unchanged after each group).
 *
 * Two pictures show a state the demo isn't in, through the page's own answers, never a drawing:
 * - `bake-out-of-date`: the editor's status read answers with a fingerprint that differs from the
 *   bake's, so the real Bake panel shows its real "Out of date" box.
 * - `wall-media-library`: six works are taken off the wall (not saved), so the library lists them.
 */

const only = process.env.GUIDE_IDS?.split(',').filter(Boolean)
const wanted = (id: GuideShotId) => !only || only.includes(id)
const anyWanted = (ids: GuideShotId[]) => ids.some(wanted)

/** Every id below, checked against shots.ts: a shot with no driver fails the run. */
const DRIVEN: GuideShotId[] = [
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
]

/** The room without the toolbar, the title pill and the hints: the same on the editor and visit pages. */
const ROOM: Box = { x: 120, y: 80, width: 1320, height: 620 }

let d: Demo

test.beforeAll(async () => {
  const missing = Object.keys(GUIDE_SHOTS).filter((id) => !DRIVEN.includes(id as GuideShotId))
  expect(missing, 'shots.ts ids with no driver in guide.shots.ts').toEqual([])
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

/** Opens the demo in the editor and waits for its room. */
async function openEditor(page: Page) {
  await page.goto(d.editPath)
  await tools(page).getByRole('button', { name: 'Hanging' }).waitFor({ timeout: 240_000 })
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await page.waitForTimeout(4000)
  await rest(page)
}

const tools = (page: Page) => page.getByRole('navigation', { name: 'Editor tools' })

/** The mouse where it shows nothing (no hover, no walk target). */
const rest = (page: Page) => page.mouse.move(720, 30)

async function settle(page: Page, ms = 1200) {
  await page.waitForTimeout(ms)
}

test('studio', async ({ page }) => {
  test.skip(!anyWanted(['studio-artworks', 'home-mark-ready']))
  if (wanted('studio-artworks')) {
    await page.goto('/dashboard/artworks')
    await page.getByRole('heading', { name: 'Artwork library' }).waitFor()
    await page.waitForLoadState('networkidle')
    await settle(page)
    await saveShot(page, 'studio-artworks')
  }
  if (wanted('home-mark-ready')) {
    await page.goto('/dashboard')
    const row = page.getByRole('region', { name: 'My exhibitions' })
    await row.waitFor()
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: /^Actions for / }).click()
    const menu = page.getByRole('menu')
    await menu.getByRole('menuitem', { name: 'Mark ready to publish…' }).waitFor()
    await settle(page, 600)
    const [a, b] = [await row.boundingBox(), await menu.boundingBox()]
    const x = Math.min(a!.x, b!.x)
    const y = Math.min(a!.y, b!.y)
    await saveShot(page, 'home-mark-ready', {
      pad: 16,
      area: {
        x,
        y,
        width: Math.max(a!.x + a!.width, b!.x + b!.width) - x,
        height: Math.max(a!.y + a!.height, b!.y + b!.height) - y,
      },
    })
  }
})

test('editor', async ({ page }) => {
  test.skip(
    !anyWanted([
      'room-draft',
      'editor-room',
      'editor-walk',
      'editor-look',
      'editor-toolbar',
      'editor-exit',
      'toolbar-hanging',
      'room-hanging-walls',
      'bake-panel',
    ]),
  )
  await openEditor(page)
  const hanging = tools(page).getByRole('button', { name: 'Hanging' })

  // As the editor opens: Hanging on, the hints at the foot of the room.
  if (wanted('editor-room')) await saveShot(page, 'editor-room')
  if (wanted('toolbar-hanging')) {
    await saveShot(page, 'toolbar-hanging', { area: { x: 0, y: 0, width: 620, height: 620 } })
  }
  if (wanted('room-hanging-walls')) {
    await saveShot(page, 'room-hanging-walls', {
      area: { x: 600, y: 150, width: 840, height: 540 },
    })
  }
  if (wanted('editor-exit')) {
    await saveShot(page, 'editor-exit', { area: { x: 0, y: 0, width: 640, height: 200 } })
  }
  if (wanted('editor-walk')) {
    // The walk target follows the mouse over the floor.
    await page.mouse.move(720, 790)
    await settle(page)
    await saveShot(page, 'editor-walk', { area: { x: 260, y: 470, width: 920, height: 430 } })
    await rest(page)
  }
  if (wanted('room-draft')) {
    // The draft as it looks to place things, without the hanging outlines.
    await hanging.click()
    await rest(page)
    await settle(page)
    await saveShot(page, 'room-draft', { area: ROOM })
    await hanging.click()
    await rest(page)
  }
  if (wanted('editor-toolbar')) {
    await tools(page).getByRole('button', { name: 'Lighting' }).click()
    await rest(page)
    // The lamp picker draws its tiles last.
    await page.waitForLoadState('networkidle').catch(() => {})
    await settle(page, 3000)
    await saveShot(page, 'editor-toolbar')
    await tools(page).getByRole('button', { name: 'Lighting' }).click()
  }
  if (wanted('bake-panel')) {
    await tools(page).getByRole('button', { name: 'Bake' }).click()
    await page
      .getByRole('complementary', { name: 'Bake the room' })
      .getByText('Bake is current')
      .waitFor()
    await rest(page)
    await settle(page)
    await saveShot(page, 'bake-panel')
    await tools(page).getByRole('button', { name: 'Bake' }).click()
  }
  if (wanted('editor-look')) {
    // Dragging turns the room: a short turn, toward the windows.
    await page.mouse.move(900, 420)
    await page.mouse.down()
    await page.mouse.move(700, 420, { steps: 25 })
    await page.mouse.up()
    await rest(page)
    await settle(page, 2000)
    await saveShot(page, 'editor-look', { area: { x: 120, y: 0, width: 1320, height: 900 } })
  }
})

test('bake out of date', async ({ page }) => {
  test.skip(!wanted('bake-out-of-date'))
  // The status read answers with a fingerprint other than the bake's: the panel's real stale state.
  await page.route('**/api/exhibitions/by-url/**', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    if (typeof body.bakeFingerprint === 'string')
      body.bakeFingerprint = `${body.bakeFingerprint}-changed`
    await route.fulfill({ response, json: body })
  })
  await openEditor(page)
  await tools(page).getByRole('button', { name: 'Bake' }).click()
  const panel = page.getByRole('complementary', { name: 'Bake the room' })
  await panel.getByText('Out of date').waitFor()
  await rest(page)
  await settle(page)
  await saveShot(page, 'bake-out-of-date', { area: { x: 700, y: 0, width: 740, height: 620 } })
})

test('wall', async ({ page }) => {
  test.skip(!anyWanted(['wall-helpers', 'wall-size', 'wall-save', 'wall-media-library']))
  await openEditor(page)
  // The long wall on the right, by its dashed outline.
  await page.mouse.dblclick(1160, 520)
  const options = page.getByRole('complementary', { name: 'Wall options' })
  await options.waitFor({ timeout: 60_000 })
  await options.getByRole('button', { name: 'Fit' }).click()
  await settle(page, 2000)
  await rest(page)
  await peek(page, 'wall')

  if (wanted('wall-save')) {
    await saveShot(page, 'wall-save', { area: { x: 0, y: 0, width: 320, height: 196 } })
  }
  if (wanted('wall-helpers')) {
    const helpers = page.getByRole('region', { name: 'Helpers' })
    // The switches' inputs are visually hidden inside their toggles: clicked through the page,
    // marked on the toggle around them.
    const person = helpers.getByRole('switch', { name: 'Person for scale' })
    await person.dispatchEvent('click')
    await rest(page)
    await settle(page)
    await peek(page, 'wall-helpers')
    const box = (await helpers.boundingBox())!
    await saveShot(page, 'wall-helpers', {
      // The panel only: at this size the wall's left end, where the figure stands, is under it.
      area: { x: 0, y: box.y - 16, width: 316, height: box.height + 32 },
      // Above each switch, so its on/off still shows.
      markers: [
        { on: helpers.getByRole('switch', { name: 'Snap to align' }).locator('..'), side: 'above' },
        { on: person.locator('..'), side: 'above' },
      ],
    })
    await person.dispatchEvent('click')
  }
  if (wanted('wall-size')) {
    await page
      .getByRole('region', { name: 'On this wall' })
      .getByRole('listitem')
      .first()
      .getByRole('button')
      .click()
    const link = page.locator('label:has([aria-label="Lock proportions when resizing"])')
    const fit = page.getByRole('button', { name: 'Use image proportions' })
    await fit.waitFor()
    await rest(page)
    await settle(page)
    await peek(page, 'wall-size')
    // The work's panel on the right, from its name to the largest print under the size.
    const largest = page.getByText(/^Largest print on sale/)
    const bottom = (await largest.boundingBox())!
    await saveShot(page, 'wall-size', {
      area: { x: 1120, y: 0, width: 320, height: bottom.y + bottom.height + 16 },
      // Beside them: on top, a marker hides the small link icon and the link's words.
      markers: [
        { on: link, side: 'above' },
        { on: fit, side: 'right' },
      ],
    })
    await page.keyboard.press('Escape')
  }
  if (wanted('wall-media-library')) {
    // Six works off the wall (not saved): the library lists the works on no wall. Delete takes
    // the selected work while the mouse is over it.
    for (let i = 0; i < 6; i++) {
      const work = page.locator('[id^="artwork-"]').first()
      const box = (await work.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await page.keyboard.press('Delete')
      await settle(page, 300)
    }
    await page.getByRole('button', { name: 'From library' }).click()
    await page
      .getByRole('heading', { name: 'Media Library' })
      .or(page.getByText('Media Library'))
      .first()
      .waitFor()
    await page.waitForLoadState('networkidle')
    await rest(page)
    await settle(page, 2000)
    await saveShot(page, 'wall-media-library', { area: { x: 0, y: 0, width: 1120, height: 900 } })
  }
})

test('baked', async ({ page }) => {
  test.skip(!anyWanted(['room-baked', 'bake-review']))
  // Opening the review records it; the demo's bake is reviewed already: answered as done.
  await page.route('**/bake/reviewed', (route) =>
    route.fulfill({ status: 200, json: { ok: true } }),
  )
  await page.goto(d.editPath.replace(/\/edit$/, '/visit?review=1'))
  await page.getByText('Baked room — exactly what visitors will see').waitFor({ timeout: 240_000 })
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await settle(page, 4000)
  await rest(page)
  if (wanted('room-baked')) await saveShot(page, 'room-baked', { area: ROOM })
  if (wanted('bake-review')) await saveShot(page, 'bake-review')
})

test('bake running', async ({ page }) => {
  test.skip(!wanted('bake-running'))
  // A real bake of the demo, in its own tab as the Bake button opens it; it can never save (the
  // runner refuses every upload), and the tab is closed after the picture.
  await page.goto(d.editPath.replace(/\/edit$/, '/visit?bake=1'))
  const message = page.getByText('Lighting the room')
  await message.waitFor({ timeout: 120_000 })
  await page.waitForTimeout(8000)
  await rest(page)
  // The tab is a quiet page: its spinner and message, not the white around them.
  const box = (await message.boundingBox())!
  const view = page.viewportSize()!
  await saveShot(page, 'bake-running', {
    area: { x: view.width / 2 - 360, y: box.y - 150, width: 720, height: 300 },
  })
  await page.close()
})
