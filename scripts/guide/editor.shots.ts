import { test, type Page } from '@playwright/test'

import { DEFAULT_SOUND_SETTINGS, type ExhibitionSound } from '@/lib/exhibitionSound'

import { peek, saveShot } from './runner'
import {
  anyWanted,
  around,
  openEditor,
  panelArea,
  rest,
  settle,
  toolPanel,
  tools,
  withDemo,
  wanted,
} from './shotKit'

/**
 * `pnpm guide:shots [ids…]`, the 3D editor's pictures for articles 5 to 9. What the pictures add
 * (a text, a video, a sound, a group, a bench switched on, a pedestal, a moved slider) stays in
 * the page: nothing is saved.
 */

const demo = withDemo()

/** The Lighting panel's parts, as each opens or closes (PanelSection's `storageKey`). */
const LIGHTING_PARTS = {
  soft: 'section-soft-light',
  ceiling: 'section-ceiling',
  track: 'section-track-lamps',
  window: 'section-window',
} as const

/** Opens the long wall on the right, fitted to the screen (as guide.shots.ts `wall`). */
async function openWall(page: Page) {
  await page.mouse.dblclick(1160, 520)
  const options = page.getByRole('complementary', { name: 'Wall options' })
  await options.waitFor({ timeout: 60_000 })
  await options.getByRole('button', { name: 'Fit' }).click()
  await settle(page, 2000)
  await rest(page)
}

const selection = (page: Page) => page.getByRole('complementary', { name: 'Selection' })
const addBar = (page: Page) => page.getByRole('navigation', { name: 'Add to the wall' })

/** Adds one item with the add bar, in the middle of the wall; it comes selected. */
async function add(page: Page, what: 'Text' | 'Video' | 'Sound') {
  await page.keyboard.press('Escape')
  await addBar(page).getByRole('button', { name: what, exact: true }).click()
  await selection(page).waitFor()
  await settle(page, 800)
}

async function lookTab(page: Page) {
  await selection(page).getByRole('tab', { name: 'Look' }).click()
  await settle(page, 600)
  await rest(page)
}

test('wall items', async ({ page }) => {
  test.skip(
    !anyWanted([
      'wall-add-bar',
      'wall-text',
      'wall-text-look',
      'wall-video',
      'wall-sound',
      'wall-groups',
    ]),
  )
  await openEditor(page, demo())
  await openWall(page)
  await peek(page, 'wall-items')

  if (wanted('wall-add-bar')) {
    const bar = addBar(page)
    const hint = page.getByText('Click to add in the middle of the wall, or drag onto the wall.')
    await saveShot(page, 'wall-add-bar', { pad: 16, area: await around(bar, hint) })
  }
  if (anyWanted(['wall-text', 'wall-text-look'])) {
    await add(page, 'Text')
    const panel = selection(page)
    await panel.getByLabel('English').fill('The Memory of Forms')
    await panel.getByLabel('Spanish').fill('La memoria de las formas')
    await rest(page)
    await settle(page, 1200)
    await peek(page, 'wall-text')
    if (wanted('wall-text')) {
      // The panel, from the text's name to its second language.
      const top = (await panel.boundingBox())!
      const spanish = (await panel.getByLabel('Spanish').boundingBox())!
      await saveShot(page, 'wall-text', {
        area: {
          x: top.x,
          y: top.y,
          width: top.width,
          height: spanish.y + spanish.height + 44 - top.y,
        },
        markers: [{ on: panel.getByLabel('Spanish'), side: 'above', gap: 40 }],
      })
    }
    if (wanted('wall-text-look')) {
      await lookTab(page)
      await saveShot(page, 'wall-text-look', { area: selection(page) })
    }
  }
  if (wanted('wall-video')) {
    await add(page, 'Video')
    await lookTab(page)
    const panel = selection(page)
    // From Video properties down: the Look tab's frame and mat come first, as for any work.
    const box = (await panel.boundingBox())!
    const heading = (await panel.getByText('Video properties', { exact: true }).boundingBox())!
    await saveShot(page, 'wall-video', {
      area: {
        x: box.x,
        y: heading.y - 20,
        width: box.width,
        height: box.y + box.height - heading.y + 20,
      },
      markers: [{ on: panel.getByLabel('Plays within'), side: 'right', gap: -72 }],
    })
  }
  if (wanted('wall-sound')) {
    await add(page, 'Sound')
    await lookTab(page)
    const panel = selection(page)
    await saveShot(page, 'wall-sound', {
      area: panel,
      markers: [{ on: panel.getByRole('switch', { name: 'Positional sound' }), side: 'left' }],
    })
  }
  if (wanted('wall-groups')) {
    await page.keyboard.press('Escape')
    // Two neighbors in the top row, wholly on screen, Shift-clicked (nothing is saved).
    const boxes = await page.locator('[id^="artwork-"]').evaluateAll((elements) =>
      elements.map((element) => {
        const r = element.getBoundingClientRect()
        return { x: r.x, y: r.y, width: r.width, height: r.height }
      }),
    )
    const onScreen = boxes.filter((b) => b.x > 330 && b.x + b.width < 1110 && b.width > 40)
    const topY = Math.min(...onScreen.map((b) => b.y))
    const pair = onScreen
      .filter((b) => Math.abs(b.y - topY) < b.height / 2)
      .sort((a, b) => a.x - b.x)
      .slice(0, 2)
    for (const [box, modifiers] of [
      [pair[0], []],
      [pair[1], ['Shift']],
    ] as const) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      for (const key of modifiers) await page.keyboard.down(key)
      await page.mouse.down()
      await page.mouse.up()
      for (const key of modifiers) await page.keyboard.up(key)
      await settle(page, 400)
    }
    // New group: the two works become Group 1, listed under Autofocus groups (not saved).
    const newGroup = page.getByRole('button', { name: 'New group' })
    await newGroup.click()
    const outline = page.getByRole('button', { name: 'Show Group 1 outline' })
    // The left panel, scrolled to its foot: the new group whole.
    await page.mouse.move(160, 600)
    await page.mouse.wheel(0, 3000)
    await settle(page, 600)
    await rest(page)
    await settle(page)
    await peek(page, 'wall-groups')
    const heading = (await page.getByText('Autofocus groups', { exact: true }).boundingBox())!
    const group = (await page.getByRole('listitem').filter({ has: outline }).boundingBox())!
    await saveShot(page, 'wall-groups', {
      pad: 16,
      area: {
        x: group.x,
        y: heading.y,
        width: group.width,
        height: group.y + group.height - heading.y,
      },
      markers: [{ on: newGroup, side: 'left' }],
    })
  }
})

test('lighting', async ({ page }) => {
  test.skip(
    !anyWanted([
      'lighting-panel',
      'lighting-all-lamps',
      'lighting-each-lamp',
      'lighting-ceiling',
      'lighting-window',
      'lighting-save',
    ]),
  )
  // Every part closed as the panel opens.
  await page.addInitScript((keys) => {
    for (const key of keys) window.localStorage.setItem(key, '0')
  }, Object.values(LIGHTING_PARTS))
  await openEditor(page, demo())
  await tools(page).getByRole('button', { name: 'Lighting' }).click()
  const panel = toolPanel(page, 'Lighting')
  await panel.waitFor()
  await rest(page)
  await settle(page)
  const part = (title: string) => panel.getByRole('button', { name: new RegExp(`^${title}`) })
  const toggle = async (title: string) => {
    await part(title).click()
    await rest(page)
    await settle(page, 600)
  }

  if (wanted('lighting-panel')) {
    await saveShot(page, 'lighting-panel', { area: await panelArea(panel) })
  }
  if (anyWanted(['lighting-all-lamps', 'lighting-each-lamp'])) {
    await toggle('Track lamps')
    if (wanted('lighting-all-lamps')) {
      await saveShot(page, 'lighting-all-lamps', {
        area: panel,
        markers: [{ on: panel.getByText('All lamps', { exact: true }), side: 'left' }],
      })
    }
    if (wanted('lighting-each-lamp')) {
      const lamp = panel.getByRole('radio', { name: /^Lamp 3,/ }).first()
      await lamp.click()
      const turn = panel.getByRole('slider', { name: / · Lamp 3 turn$/ })
      await turn.scrollIntoViewIfNeeded()
      await rest(page)
      await settle(page)
      await peek(page, 'lighting-each-lamp')
      await saveShot(page, 'lighting-each-lamp', {
        area: panel,
        markers: [
          { on: lamp, side: 'above', gap: 10 },
          { on: panel.getByText('Turn', { exact: true }), side: 'left' },
          { on: panel.getByText('Position along the track', { exact: true }), side: 'left' },
        ],
      })
    }
    await toggle('Track lamps')
  }
  if (wanted('lighting-ceiling')) {
    await toggle('Soft light')
    await toggle('Ceiling lights')
    await saveShot(page, 'lighting-ceiling', { area: await panelArea(panel) })
    await toggle('Soft light')
    await toggle('Ceiling lights')
  }
  if (wanted('lighting-window')) {
    await toggle('Window')
    await saveShot(page, 'lighting-window', {
      area: await panelArea(panel),
      markers: [{ on: panel.getByText('Daylight', { exact: true }), side: 'left' }],
    })
    await toggle('Window')
  }
  if (wanted('lighting-save')) {
    // One step on a slider: the panel says it isn't saved yet.
    await toggle('Soft light')
    await panel.getByRole('slider', { name: 'Soft light brightness' }).press('ArrowRight')
    const status = panel.getByText('Unsaved changes')
    await status.waitFor()
    const save = panel.getByRole('button', { name: 'Save', exact: true })
    await rest(page)
    await settle(page, 600)
    await saveShot(page, 'lighting-save', {
      pad: 20,
      area: await around(status, save),
      markers: [{ on: save, side: 'left' }],
    })
  }
})

test('room panels', async ({ page }) => {
  test.skip(
    !anyWanted([
      'walls-panel',
      'windows-panel',
      'floor-panel',
      'benches-panel',
      'panels-panel',
      'view-panel',
    ]),
  )
  await openEditor(page, demo())
  for (const [id, tool, title] of [
    ['walls-panel', 'Walls', 'Walls & ceiling'],
    ['windows-panel', 'Windows', 'Windows'],
    ['floor-panel', 'Floor', 'Floor'],
    ['view-panel', 'View', 'View'],
  ] as const) {
    if (!wanted(id)) continue
    await tools(page).getByRole('button', { name: tool, exact: true }).click()
    const panel = toolPanel(page, title)
    await panel.waitFor()
    await rest(page)
    await settle(page)
    await saveShot(page, id, { area: await panelArea(panel) })
    await tools(page).getByRole('button', { name: tool, exact: true }).click()
  }
  for (const [id, tool, title, item] of [
    ['benches-panel', 'Benches', 'Benches', 'Room 1 · Bench 1'],
    ['panels-panel', 'Panels', 'Display panels', 'Room 1 · Panel 1'],
  ] as const) {
    if (!wanted(id)) continue
    await tools(page).getByRole('button', { name: tool, exact: true }).click()
    const panel = toolPanel(page, title)
    await panel.waitFor()
    // Switched on in the page only (its switch's input is visually hidden: clicked through it).
    const on = panel.getByRole('switch', { name: item })
    if (!(await on.isChecked())) await on.dispatchEvent('click')
    await rest(page)
    await settle(page, 2000)
    await peek(page, id)
    await saveShot(page, id, { area: panel })
    await on.dispatchEvent('click')
    await tools(page).getByRole('button', { name: tool, exact: true }).click()
  }
})

/**
 * The panel with a sound, through the page's own answer (as `bake-out-of-date`): the demo has
 * none, and nothing is uploaded or saved.
 */
const DEMO_SOUND = {
  ...DEFAULT_SOUND_SETTINGS,
  url: 'https://guide.invalid/sound.mp3',
  fileName: 'rain-in-the-room.mp3',
  bytes: 7_130_000,
  durationSec: 252,
  credit: 'Sound: the artist, Rain (2026)',
  rightsConfirmedBy: '',
  rightsConfirmedAt: '',
} satisfies ExhibitionSound

test('exhibition sound, no file yet', async ({ page }) => {
  test.skip(!wanted('sound-upload'))
  await openEditor(page, demo())
  await tools(page).getByRole('button', { name: 'Sound', exact: true }).click()
  const panel = toolPanel(page, 'Exhibition sound')
  await panel.getByRole('checkbox').check()
  await panel.getByLabel('Credit').fill(DEMO_SOUND.credit)
  await rest(page)
  await settle(page)
  await saveShot(page, 'sound-upload', { area: await panelArea(panel) })
})

test('exhibition sound', async ({ page }) => {
  test.skip(!anyWanted(['sound-settings', 'sound-credit', 'sound-panel']))
  await page.route('**/api/exhibitions/by-url/**', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    await route.fulfill({ response, json: { ...body, exhibitionSound: DEMO_SOUND } })
  })
  await openEditor(page, demo())
  await tools(page).getByRole('button', { name: 'Sound', exact: true }).click()
  const panel = toolPanel(page, 'Exhibition sound')
  await panel.getByRole('button', { name: 'Play the preview' }).waitFor()
  await rest(page)
  await settle(page)
  if (wanted('sound-panel')) await saveShot(page, 'sound-panel', { area: panel })
  if (wanted('sound-settings')) {
    await saveShot(page, 'sound-settings', {
      pad: 12,
      area: await around(
        panel.getByText('Volume', { exact: true }),
        panel.getByRole('switch', { name: 'Loop' }).locator('..'),
        panel.getByText(/^Lowers to a quarter/),
      ),
    })
  }
  if (wanted('sound-credit')) {
    await saveShot(page, 'sound-credit', {
      pad: 12,
      area: await around(
        panel.getByText('Credit', { exact: true }),
        panel.getByLabel('Credit'),
        panel.getByText('Shown in About this exhibition.'),
      ),
    })
  }
})

test('floor plan', async ({ page }) => {
  test.skip(!anyWanted(['floor-view', 'floor-pedestal', 'floor-save']))
  await openEditor(page, demo())
  await tools(page).getByRole('button', { name: 'Floor plan' }).click()
  const bar = page.getByRole('navigation', { name: 'Add to the floor' })
  await bar.waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await rest(page)
  await settle(page, 2000)
  await peek(page, 'floor-view')
  if (wanted('floor-view')) await saveShot(page, 'floor-view')
  if (anyWanted(['floor-pedestal', 'floor-save'])) {
    await bar.getByRole('button', { name: 'Pedestal' }).click()
    await rest(page)
    await settle(page, 1500)
    await peek(page, 'floor-pedestal')
    if (wanted('floor-pedestal')) await saveShot(page, 'floor-pedestal')
    if (wanted('floor-save')) {
      const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
      const close = page.getByRole('button', { name: 'Save & close' })
      await saveShot(page, 'floor-save', { pad: 16, area: await around(cancel, close) })
    }
  }
})
