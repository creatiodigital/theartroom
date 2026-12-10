import { expect, test, type Page } from '@playwright/test'

import { GUIDE_CLIPS, type GuideClipId } from '@/content/guide/shots'

import { Hand, Recording, showCursor } from './clip'
import { demo, demoState, prepareContext, type Demo } from './runner'

/**
 * `pnpm guide:clips [ids…]`: the guide's clips (`GUIDE_CLIPS` in src/content/guide/shots.ts), each
 * a whole task in the Guide demo at a calm pace, recorded on the real GPU (clip.ts). Like the
 * shots, nothing is ever saved: the runner refuses writes, the demo is checked unchanged after
 * each clip, and where a task ends with Save, the page's save requests are answered "done" in the
 * browser (they never reach the server).
 */

const only = process.env.GUIDE_IDS?.split(',').filter(Boolean)
const wanted = (id: GuideClipId) => !only || only.includes(id)

/** Every id below, checked against shots.ts: a clip with no driver fails the run. */
const DRIVEN: GuideClipId[] = [
  'moving-around',
  'hanging-works',
  'baking',
  'lighting',
  'text-on-a-wall',
  'display-panel',
]

let d: Demo

test.beforeAll(async () => {
  const missing = Object.keys(GUIDE_CLIPS).filter((id) => !DRIVEN.includes(id as GuideClipId))
  expect(missing, 'GUIDE_CLIPS ids with no driver in guide.clips.ts').toEqual([])
  d = await demo()
})

test.beforeEach(async ({ context }) => {
  await prepareContext(context)
  await showCursor(context)
})

test.afterEach(async () => {
  expect(await demoState(d.exhibitionId), 'a clip changed the demo: re-run guide:seed').toBe(
    d.settledAt,
  )
})

const tools = (page: Page) => page.getByRole('navigation', { name: 'Editor tools' })

/** Opens the demo in the editor and waits for its room (not recorded). */
async function openEditor(page: Page, hand: Hand) {
  await page.goto(d.editPath)
  await tools(page).getByRole('button', { name: 'Hanging' }).waitFor({ timeout: 240_000 })
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await page.waitForTimeout(4000)
  await hand.place({ x: 720, y: 40 })
}

/** The wall view's three save requests, answered "done" in the browser: nothing is stored. */
async function answerSaves(page: Page) {
  await page.route('**/api/artworks/batch', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 200, json: { ok: true } })
      : route.fallback(),
  )
  await page.route('**/api/exhibition-artworks', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 200, json: { ok: true } })
      : route.fallback(),
  )
  await page.route(`**/api/exhibitions/${d.exhibitionId}`, (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 200, json: { ok: true } })
      : route.fallback(),
  )
}

test('moving-around', async ({ page }) => {
  test.skip(!wanted('moving-around'))
  const hand = new Hand(page)
  await openEditor(page, hand)
  const clip = new Recording('moving-around')
  await clip.part(page, async () => {
    await page.waitForTimeout(600)
    // Drag to look around: dragging right turns toward the long wall of works on the left.
    await hand.drag({ x: 620, y: 430 }, { x: 840, y: 430 }, 1500)
    await page.waitForTimeout(700)
    // Click the floor to walk: close in front (a click far off crosses the whole room).
    await hand.move({ x: 720, y: 800 }, 700)
    await page.waitForTimeout(400)
    await hand.click()
    await page.waitForTimeout(2400)
    // Once more, a little closer to the works.
    await hand.move({ x: 760, y: 820 }, 600)
    await page.waitForTimeout(300)
    await hand.click()
    await page.waitForTimeout(2200)
    // Or the keys: a few steps back.
    await hand.move({ x: 720, y: 40 }, 600)
    await page.keyboard.down('ArrowDown')
    await page.waitForTimeout(1000)
    await page.keyboard.up('ArrowDown')
    await page.waitForTimeout(1000)
  })
  await clip.save({ posterAt: 0.3 })
})

type Rect = { id: string; x: number; y: number; width: number; height: number }
const middle = (r: { x: number; y: number; width: number; height: number }) => ({
  x: r.x + r.width / 2,
  y: r.y + r.height / 2,
})

/** The works on the open wall, where they are on screen. */
const wallWorks = (page: Page): Promise<Rect[]> =>
  page.locator('[id^="artwork-"]').evaluateAll((elements) =>
    elements.map((element) => {
      const r = element.getBoundingClientRect()
      return { id: element.id, x: r.x, y: r.y, width: r.width, height: r.height }
    }),
  )

test('hanging-works', async ({ page }) => {
  test.skip(!wanted('hanging-works'))
  await answerSaves(page)
  const hand = new Hand(page)
  await openEditor(page, hand)
  const wall = { x: 1160, y: 520 }
  const options = page.getByRole('complementary', { name: 'Wall options' })
  const view = page.viewportSize()!

  // Not recorded: the work nearest the middle of the bottom row taken off the long wall and the
  // wall closed (its save answered in the browser), so the clip hangs it back from the library:
  // a click adds a work in the middle of the wall, right next to its gap.
  await page.mouse.dblclick(wall.x, wall.y)
  await options.waitFor({ timeout: 60_000 })
  await page.waitForTimeout(1500)
  const before = await wallWorks(page)
  const rowY = Math.max(...before.map((w) => w.y))
  const bottomRow = before.filter((w) => Math.abs(w.y - rowY) < w.height / 2)
  const byMiddle = (w: Rect) => Math.abs(middle(w).x - view.width / 2)
  const gap = bottomRow.reduce((a, b) => (byMiddle(a) <= byMiddle(b) ? a : b))
  // A neighbor in the same row, to find the gap again if the wall opens at another zoom.
  const neighbor = bottomRow
    .filter((w) => w.id !== gap.id)
    .reduce((a, b) => (Math.abs(a.x - gap.x) <= Math.abs(b.x - gap.x) ? a : b))
  await page.mouse.click(middle(gap).x, middle(gap).y)
  // Its width on the wall: a work comes back from the library as a 25 cm square, sized by hand.
  const width = await page.getByLabel(/^Width/).inputValue()
  await page.keyboard.press('Delete')
  await page.waitForTimeout(400)
  expect(await page.locator(`[id="${gap.id}"]`).count(), 'the work came off the wall').toBe(0)
  await page.getByRole('button', { name: 'Save & close' }).click()
  await options.waitFor({ state: 'hidden', timeout: 30_000 })
  await page.waitForTimeout(2500)
  await hand.place({ x: 720, y: 40 })

  const library = page
    .locator('[data-no-deselect="true"]')
    .filter({ has: page.getByRole('heading', { name: 'Media Library' }) })
  const clip = new Recording('hanging-works')
  await clip.part(page, async () => {
    await page.waitForTimeout(300)
    // Double-click a dashed wall.
    await hand.dblclick(wall, 700)
    await options.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(800)
    // From library: the work, added in the middle of the wall.
    await hand.click(await Hand.center(page.getByRole('button', { name: 'From library' })), {
      ms: 600,
    })
    await library.waitFor()
    await page.waitForTimeout(600)
    await hand.click(await Hand.center(library.locator('[draggable="true"]').first()), {
      ms: 600,
    })
    await page.locator(`[id="${gap.id}"]`).waitFor()
    await page.waitForTimeout(500)
    await hand.click(await Hand.center(library.getByRole('button', { name: 'Close' })), {
      ms: 500,
    })
    await library.waitFor({ state: 'hidden' })
    await page.waitForTimeout(300)
    // Get the size right: its width, then Use image proportions for its height.
    const widthField = page.getByLabel(/^Width/)
    await hand.click(await Hand.center(widthField), { ms: 700 })
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type(width, { delay: 150 })
    await page.waitForTimeout(300)
    await hand.click(
      await Hand.center(page.getByRole('button', { name: 'Use image proportions' })),
      { ms: 500 },
    )
    await page.waitForTimeout(600)
    // Line it up: dragged into its gap, where Snap to align sets it.
    const added = (await page.locator(`[id="${gap.id}"]`).boundingBox())!
    const now = (await page.locator(`[id="${neighbor.id}"]`).boundingBox())!
    const k = now.width / neighbor.width
    const target = {
      x: middle(now).x + (middle(gap).x - middle(neighbor).x) * k,
      y: middle(now).y + (middle(gap).y - middle(neighbor).y) * k,
    }
    await hand.drag(middle(added), target, 1000)
    await page.waitForTimeout(600)
    // Save & close: back in the room, the work on its wall.
    await hand.click(await Hand.center(page.getByRole('button', { name: 'Save & close' })), {
      ms: 800,
    })
    await options.waitFor({ state: 'hidden', timeout: 30_000 })
    await hand.move({ x: 720, y: 40 }, 500)
    await page.waitForTimeout(1300)
  })
  await clip.save({ posterAt: 14 })
})

test('baking', async ({ page, context }) => {
  test.skip(!wanted('baking'))
  // The status read answers with a fingerprint other than the bake's: the panel's real "Out of
  // date" (as guide.shots.ts bake-out-of-date). Opening the review records it: answered as done.
  await page.route('**/api/exhibitions/by-url/**', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    if (typeof body.bakeFingerprint === 'string')
      body.bakeFingerprint = `${body.bakeFingerprint}-changed`
    await route.fulfill({ response, json: body })
  })
  await context.route('**/bake/reviewed', (route) =>
    route.fulfill({ status: 200, json: { ok: true } }),
  )
  const hand = new Hand(page)
  await openEditor(page, hand)
  const panel = page.getByRole('complementary', { name: 'Bake the room' })

  const clip = new Recording('baking')
  let bakeTab: Page | undefined
  await clip.part(page, async () => {
    await page.waitForTimeout(800)
    await hand.click(await Hand.center(tools(page).getByRole('button', { name: 'Bake' })), {
      ms: 1000,
    })
    await panel.getByText('Out of date').waitFor()
    await page.waitForTimeout(1200)
    // Click Bake: it runs in its own tab.
    const opened = context.waitForEvent('page')
    await hand.click(await Hand.center(panel.getByRole('button', { name: 'Bake', exact: true })), {
      ms: 900,
    })
    bakeTab = await opened
    await page.waitForTimeout(600)
  })

  // The bake in its tab, once it is under way (it can never save: the runner refuses uploads).
  await bakeTab!.waitForLoadState('domcontentloaded')
  await bakeTab!.waitForTimeout(12_000)
  const bakeHand = new Hand(bakeTab!)
  await bakeHand.place({ x: 720, y: 40 })
  await clip.part(bakeTab!, async () => {
    await bakeTab!.waitForTimeout(3200)
  })
  await bakeTab!.close()

  // Check the result: the baked room, as View baked room opens it.
  const review = await context.newPage()
  await review.goto(d.editPath.replace(/\/edit$/, '/visit?review=1'))
  await review
    .getByText('Baked room — exactly what visitors will see')
    .waitFor({ timeout: 240_000 })
  await review.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await review.waitForTimeout(4000)
  const reviewHand = new Hand(review)
  await reviewHand.place({ x: 720, y: 40 })
  await clip.part(review, async () => {
    await review.waitForTimeout(600)
    await reviewHand.drag({ x: 860, y: 430 }, { x: 700, y: 430 }, 1800)
    await review.waitForTimeout(900)
  })
  await clip.save({ posterAt: 6 })
})

test('lighting', async ({ page }) => {
  test.skip(!wanted('lighting'))
  // Track lamps open, the other parts closed, as the panel opens.
  await page.addInitScript(() => {
    for (const key of ['section-soft-light', 'section-ceiling', 'section-window']) {
      window.localStorage.setItem(key, '0')
    }
    window.localStorage.setItem('section-track-lamps', '1')
  })
  const hand = new Hand(page)
  await openEditor(page, hand)
  const panel = page.getByRole('complementary', { name: 'Lighting' })
  // Not recorded: the view turned toward the long wall on the left, where the lamp below lights
  // its first works (from the opening view, that light is at the picture's very edge).
  await page.mouse.move(560, 430)
  await page.mouse.down()
  await page.mouse.move(960, 430, { steps: 30 })
  await page.mouse.up()
  // The walking hint stays where the room opened (now the picture's edge): its 9 s run out first.
  await page
    .getByText('Click anywhere in the room to move')
    .waitFor({ state: 'hidden', timeout: 30_000 })
  await page.waitForTimeout(1000)
  await hand.place({ x: 720, y: 40 })

  const clip = new Recording('lighting')
  await clip.part(page, async () => {
    await page.waitForTimeout(500)
    await hand.click(await Hand.center(tools(page).getByRole('button', { name: 'Lighting' })), {
      ms: 700,
    })
    await panel.waitFor()
    await page.waitForTimeout(600)
    // Each lamp: the 25th tile (Room 2 · Lamp 11), the one lighting that wall.
    const lamp = panel.getByRole('radio', { name: /^Lamp \d+,/ }).nth(24)
    await lamp.scrollIntoViewIfNeeded()
    await hand.click(await Hand.center(lamp), { ms: 700 })
    await page.waitForTimeout(500)
    // Turn it: its slider, dragged (only in the page: never saved).
    const turn = panel.getByRole('slider', { name: / turn$/ }).first()
    await turn.scrollIntoViewIfNeeded()
    const box = (await turn.boundingBox())!
    const value = Number(await turn.inputValue())
    const at = (v: number) => ({
      x: box.x + ((v + 180) / 360) * box.width,
      y: box.y + box.height / 2,
    })
    await hand.drag(at(value), at(value + 55), 1500)
    await page.waitForTimeout(700)
    // Its switch: off, then on again.
    const name = (await turn.getAttribute('aria-label'))!.replace(/ turn$/, '')
    const toggle = panel.getByRole('switch', { name, exact: true }).locator('..')
    await hand.click(await Hand.center(toggle), { ms: 700 })
    await page.waitForTimeout(1000)
    await hand.click(await Hand.center(toggle), { ms: 400 })
    await page.waitForTimeout(900)
    await hand.move({ x: 720, y: 40 }, 500)
    await page.waitForTimeout(300)
  })
  await clip.save({ posterAt: 5 })
})

test('text-on-a-wall', async ({ page }) => {
  test.skip(!wanted('text-on-a-wall'))
  await answerSaves(page)
  const hand = new Hand(page)
  await openEditor(page, hand)
  const wall = { x: 1160, y: 520 }
  const options = page.getByRole('complementary', { name: 'Wall options' })
  const selection = page.getByRole('complementary', { name: 'Selection' })
  const addBar = page.getByRole('navigation', { name: 'Add to the wall' })

  const clip = new Recording('text-on-a-wall')
  await clip.part(page, async () => {
    await page.waitForTimeout(300)
    // Double-click a dashed wall.
    await hand.dblclick(wall, 700)
    await options.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(900)
    // Text, in the add bar: a text in the middle of the wall, selected.
    const before = new Set((await wallWorks(page)).map((w) => w.id))
    await hand.click(await Hand.center(addBar.getByRole('button', { name: 'Text', exact: true })), {
      ms: 800,
    })
    await selection.waitFor()
    await page.waitForTimeout(700)
    // Its words.
    const english = selection.getByLabel('English')
    await hand.click(await Hand.center(english), { ms: 700 })
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('The Memory of Forms', { delay: 110 })
    await page.waitForTimeout(700)
    // Placed under the works, in the middle of the wall.
    const text = (await wallWorks(page)).find((w) => !before.has(w.id))
    expect(text, 'the text is on the wall').toBeTruthy()
    const works = (await wallWorks(page)).filter((w) => before.has(w.id))
    const below = Math.max(...works.map((w) => w.y + w.height))
    const view = page.viewportSize()!
    await hand.drag(middle(text!), { x: view.width / 2, y: below + 70 }, 1300)
    await page.waitForTimeout(900)
    // Save & close: back in the room.
    await hand.click(await Hand.center(page.getByRole('button', { name: 'Save & close' })), {
      ms: 800,
    })
    await options.waitFor({ state: 'hidden', timeout: 30_000 })
    await hand.move({ x: 720, y: 40 }, 500)
    await page.waitForTimeout(1300)
  })
  await clip.save({ posterAt: 9 })
})

test('display-panel', async ({ page }) => {
  test.skip(!wanted('display-panel'))
  const hand = new Hand(page)
  await openEditor(page, hand)
  const panel = page.getByRole('complementary', { name: 'Display panels' })
  const who = 'Room 1 · Panel 1'

  const clip = new Recording('display-panel')
  await clip.part(page, async () => {
    await page.waitForTimeout(400)
    await hand.click(await Hand.center(tools(page).getByRole('button', { name: 'Panels' })), {
      ms: 700,
    })
    await panel.waitFor()
    await page.waitForTimeout(600)
    // Switch one on (only in the page: never saved).
    const on = panel.getByRole('switch', { name: who, exact: true })
    await hand.click(await Hand.center(on.locator('..')), { ms: 700 })
    await expect(on).toBeChecked()
    await page.waitForTimeout(1000)
    // Move it across the room, a little; then turn it.
    const slide = async (name: string, min: number, max: number, by: number, ms: number) => {
      const slider = panel.getByRole('slider', { name: `${who} ${name}`, exact: true })
      await slider.scrollIntoViewIfNeeded()
      const box = (await slider.boundingBox())!
      const value = Number(await slider.inputValue())
      const at = (v: number) => ({
        x: box.x + ((v - min) / (max - min)) * box.width,
        y: box.y + box.height / 2,
      })
      await hand.drag(at(value), at(value + by), ms)
      await page.waitForTimeout(600)
    }
    await slide('across', -15, 15, -2, 1200)
    await slide('turn', -180, 180, 35, 1300)
    await hand.move({ x: 720, y: 40 }, 500)
    await page.waitForTimeout(400)
  })
  await clip.save({ posterAt: 5 })
})
