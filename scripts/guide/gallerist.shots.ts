import { test, type Page } from '@playwright/test'

import { DEMO_GALLERIST } from './demo'
import {
  DEMO_SESSION,
  ensureDemoGallerist,
  GALLERIST_SESSION,
  peek,
  prepareContext,
  releaseDemoLocks,
  saveShot,
  signInOnce,
} from './runner'
import { anyWanted, around, rest, settle, withDemo, wanted } from './shotKit'

/**
 * `pnpm guide:shots [ids…]`, the gallerist articles' pictures (12 and 13), as the demo gallerist
 * who manages the demo artist (`ensureDemoGallerist`). View as is a cookie of this browser only.
 * `editor-locked` opens the editor as the demo artist in a second browser first, so the gallerist,
 * viewing as them, finds it in use.
 */

const demo = withDemo()

// Not the artist's session: each test signs in as the demo gallerist.
test.use({ storageState: { cookies: [], origins: [] } })

async function asGallerist(page: Page) {
  await ensureDemoGallerist()
  await signInOnce(page, DEMO_GALLERIST, GALLERIST_SESSION)
}

const viewAs = (page: Page) => page.getByRole('button', { name: /^View the studio as Guide Demo$/ })

async function openArtists(page: Page) {
  await page.goto('/gallerist/artists')
  await viewAs(page).waitFor()
  await page.waitForLoadState('networkidle')
  await settle(page, 600)
}

/** View as the demo artist, from their card: the studio opens as them. */
async function viewAsArtist(page: Page) {
  await openArtists(page)
  await viewAs(page).click()
  await page
    .getByText(/Viewing as /)
    .first()
    .waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
}

test('gallerist pages', async ({ page }) => {
  test.skip(!anyWanted(['gallerist-artists', 'gallerist-permissions', 'studio-viewing-as']))
  await releaseDemoLocks()
  await asGallerist(page)
  if (wanted('gallerist-artists')) {
    await openArtists(page)
    await saveShot(page, 'gallerist-artists', { markers: [{ on: viewAs(page), side: 'below' }] })
  }
  if (wanted('gallerist-permissions')) {
    await page.goto('/gallerist/permissions')
    await page.getByRole('heading', { name: 'What gallerists can do' }).waitFor()
    await page.waitForLoadState('networkidle')
    await settle(page)
    await saveShot(page, 'gallerist-permissions')
  }
  if (wanted('studio-viewing-as')) {
    await viewAsArtist(page)
    await settle(page)
    await peek(page, 'studio-viewing-as')
    const stop = page.getByRole('button', { name: 'Stop impersonating' })
    await saveShot(page, 'studio-viewing-as', { markers: [{ on: stop, side: 'below' }] })
  }
})

test('gallerist exhibitions', async ({ page }) => {
  test.skip(
    !anyWanted(['gallerist-exhibitions', 'gallerist-exhibition-status', 'gallerist-mark-ready']),
  )
  await releaseDemoLocks()
  await asGallerist(page)
  if (wanted('gallerist-exhibitions')) {
    await page.goto('/gallerist/exhibitions')
    await page
      .getByRole('radiogroup', { name: 'Stage' })
      .or(page.getByText('Drafts ('))
      .first()
      .waitFor()
    await page.waitForLoadState('networkidle')
    await settle(page)
    await saveShot(page, 'gallerist-exhibitions')
  }
  if (anyWanted(['gallerist-exhibition-status', 'gallerist-mark-ready'])) {
    await page.goto(`/gallerist/exhibitions/${demo().exhibitionId}`)
    await page.getByRole('heading', { name: 'Getting it ready' }).waitFor()
    await page.waitForLoadState('networkidle')
    await settle(page)
    const mark = page.getByRole('button', { name: 'Mark ready to publish', exact: true })
    if (wanted('gallerist-exhibition-status')) {
      await saveShot(page, 'gallerist-exhibition-status')
    }
    if (wanted('gallerist-mark-ready')) {
      await mark.click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('Message for The Art Room (optional)').waitFor()
      await settle(page, 600)
      await saveShot(page, 'gallerist-mark-ready', { area: dialog })
    }
  }
})

test('editor locked', async ({ page, browser }) => {
  test.skip(!wanted('editor-locked'))
  await releaseDemoLocks()
  // The demo artist opens the editor first: it's theirs while they're in it.
  const { viewport, deviceScaleFactor } = test.info().project.use
  const artist = await browser.newContext({
    viewport,
    deviceScaleFactor,
    storageState: DEMO_SESSION,
  })
  await prepareContext(artist)
  const artistPage = await artist.newPage()
  await artistPage.goto(demo().editPath)
  await artistPage
    .getByRole('navigation', { name: 'Editor tools' })
    .getByRole('button', { name: 'Hanging' })
    .waitFor({ timeout: 240_000 })

  await asGallerist(page)
  await viewAsArtist(page)
  await page.goto(demo().editPath)
  await page.getByText(/is editing this exhibition\./).waitFor({ timeout: 240_000 })
  await page.waitForLoadState('networkidle', { timeout: 120_000 }).catch(() => {})
  await settle(page, 4000)
  await rest(page)
  await peek(page, 'editor-locked')
  // Its message: the room isn't drawn while someone else edits it.
  const title = page.getByText(/is editing this exhibition\./)
  await saveShot(page, 'editor-locked', {
    pad: 32,
    area: await around(title, page.getByRole('link', { name: 'Exhibition settings' })),
  })
  await artist.close()
})
