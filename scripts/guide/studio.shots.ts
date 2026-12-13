import { test, type Page } from '@playwright/test'

import { saveShot } from './runner'
import { anyWanted, around, settle, withDemo, wanted } from './shotKit'

/**
 * `pnpm guide:shots [ids…]`, the studio's pictures for articles 1, 2, 8 and 11, as the Guide demo
 * artist. Dialogs are opened and never confirmed. Two show a stage the demo isn't in, through
 * Home's own list answer (`stage`): ready to publish (`home-ready`), and live with changes
 * (`home-live-pending`).
 */

const demo = withDemo()

const exhibitions = (page: Page) => page.getByRole('region', { name: 'My exhibitions' })

async function openHome(page: Page) {
  await page.goto('/dashboard')
  await exhibitions(page)
    .getByRole('button', { name: /^Actions for / })
    .waitFor()
  await page.waitForLoadState('networkidle')
  await settle(page, 600)
}

/** Home's list read, answered with the demo's row changed: what Home shows at another stage. */
async function homeAt(page: Page, change: Record<string, unknown>) {
  await page.route(`**/api/exhibitions?userId=*`, async (route) => {
    const response = await route.fetch()
    const rows = (await response.json()) as Record<string, unknown>[]
    const json = rows.map((row) => (row.id === demo().exhibitionId ? { ...row, ...change } : row))
    await route.fulfill({ response, json })
  })
}

/** Home's list with the demo's menu open: the list's box and the menu's. */
async function homeMenu(page: Page, id: 'home-ready' | 'home-live-pending', item: string) {
  await openHome(page)
  await exhibitions(page)
    .getByRole('button', { name: /^Actions for / })
    .click()
  const menu = page.getByRole('menu')
  await menu.getByRole('menuitem', { name: item }).waitFor()
  await settle(page, 600)
  await saveShot(page, id, {
    pad: 16,
    area: await around(exhibitions(page), menu),
    markers: [{ on: menu.getByRole('menuitem', { name: item }), side: 'left' }],
  })
}

test('studio pages', async ({ page }) => {
  test.skip(
    !anyWanted([
      'studio-menu',
      'studio-home',
      'studio-profile',
      'studio-pickup-address',
      'studio-sales',
    ]),
  )
  if (anyWanted(['studio-menu', 'studio-home'])) {
    await openHome(page)
    if (wanted('studio-menu')) {
      await saveShot(page, 'studio-menu', {
        area: page.getByRole('navigation', { name: 'Artist' }),
      })
    }
    if (wanted('studio-home')) {
      const row = exhibitions(page)
      await saveShot(page, 'studio-home', {
        pad: 16,
        area: row,
        markers: [{ on: row.getByRole('link', { name: 'Edit 3D space' }), side: 'below' }],
      })
    }
  }
  for (const [id, path, heading] of [
    ['studio-profile', '/dashboard/profile', 'Profile'],
    ['studio-pickup-address', '/dashboard/profile/pickup-address', 'Pickup address for originals'],
    ['studio-sales', '/dashboard/sales', 'Print sales'],
  ] as const) {
    if (!wanted(id)) continue
    await page.goto(path)
    await page.getByRole('heading', { name: heading, exact: true }).first().waitFor()
    await page.waitForLoadState('networkidle')
    await settle(page)
    await saveShot(page, id)
  }
})

/** An artwork's editor with Sell as unique piece switched on, never saved. */
test('sell an original', async ({ page }) => {
  test.skip(!wanted('artwork-sell-original'))
  const works = page.waitForResponse(/\/api\/artworks\?/)
  await page.goto('/dashboard/artworks')
  const listed = (await (await works).json()) as { id: string; artworkType: string }[]
  const image = listed.find((work) => work.artworkType === 'image')
  if (!image) throw new Error('Guide shot: the demo has no image')
  await page.goto(`/dashboard/artworks/${image.id}/edit`)
  const section = page.getByRole('region', { name: 'Sell as unique piece' })
  await section.waitFor()
  await page.waitForLoadState('networkidle')
  await section.locator('label', { has: page.getByRole('switch') }).click()
  const heading = section.getByRole('heading', { name: 'Sell as unique piece' })
  await heading.scrollIntoViewIfNeeded()
  await settle(page, 600)
  await saveShot(page, 'artwork-sell-original', {
    pad: 16,
    area: await around(
      heading,
      section.getByRole('switch').locator('..'),
      section.getByRole('list').first().locator('..'),
    ),
    markers: [{ on: section.getByRole('switch').locator('..'), side: 'left' }],
  })
})

test('new exhibition', async ({ page }) => {
  test.skip(!anyWanted(['home-new-exhibition', 'new-exhibition-dialog']))
  await openHome(page)
  const button = exhibitions(page).getByRole('button', { name: 'New exhibition' })
  if (wanted('home-new-exhibition')) {
    await saveShot(page, 'home-new-exhibition', {
      pad: 16,
      area: exhibitions(page),
      markers: [{ on: button, side: 'left' }],
    })
  }
  if (wanted('new-exhibition-dialog')) {
    await button.click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#exhibitionTitle').fill('Forms in Light')
    // The address is checked as you type (a read): wait for its answer.
    await page.waitForLoadState('networkidle')
    await settle(page, 800)
    await saveShot(page, 'new-exhibition-dialog', {
      pad: 0,
      area: dialog,
      markers: [
        { on: dialog.locator('#exhibitionTitle'), side: 'right', gap: -24 },
        { on: dialog.getByText('Paris', { exact: true }), side: 'right', gap: 24 },
      ],
    })
  }
})

test('exhibition settings', async ({ page }) => {
  test.skip(!anyWanted(['exhibition-settings', 'exhibition-languages']))
  await page.goto(`/dashboard/exhibitions/${demo().exhibitionId}/settings`)
  await page.getByRole('heading', { name: 'Exhibition settings' }).waitFor()
  await page.waitForLoadState('networkidle')
  await settle(page)
  if (wanted('exhibition-settings')) await saveShot(page, 'exhibition-settings')
  if (wanted('exhibition-languages')) {
    const languages = page.getByRole('region', { name: 'Languages' })
    await languages.scrollIntoViewIfNeeded()
    await settle(page, 600)
    await saveShot(page, 'exhibition-languages', { pad: 16, area: languages })
  }
})

test('add an object', async ({ page }) => {
  test.skip(!wanted('artwork-add-object'))
  await page.goto('/dashboard/artworks')
  await page.getByRole('heading', { name: 'Artwork library' }).waitFor()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Add artwork' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Object', { exact: true }).click()
  await settle(page, 600)
  await saveShot(page, 'artwork-add-object', {
    area: dialog,
    markers: [{ on: dialog.getByText('Object', { exact: true }), side: 'below' }],
  })
})

test('ready to publish', async ({ page }) => {
  test.skip(!anyWanted(['mark-ready-dialog', 'home-ready', 'home-live-pending']))
  if (wanted('mark-ready-dialog')) {
    await openHome(page)
    await exhibitions(page)
      .getByRole('button', { name: /^Actions for / })
      .click()
    await page.getByRole('menuitem', { name: 'Mark ready to publish…' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Message for The Art Room (optional)').waitFor()
    await settle(page, 600)
    await saveShot(page, 'mark-ready-dialog', { area: dialog })
    await page.keyboard.press('Escape')
  }
  if (wanted('home-ready')) {
    await homeAt(page, { stage: 'ready' })
    await homeMenu(page, 'home-ready', 'Back to draft…')
    await page.unrouteAll({ behavior: 'wait' })
  }
  if (wanted('home-live-pending')) {
    await homeAt(page, { stage: 'draft', published: true, hasPendingChanges: true })
    await homeMenu(page, 'home-live-pending', 'Mark ready to re-publish…')
  }
})
