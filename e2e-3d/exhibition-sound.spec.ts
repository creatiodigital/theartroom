import { expect, test, type Page } from '@playwright/test'

import { DEFAULT_SOUND_SETTINGS, type ExhibitionSound } from '@/lib/exhibitionSound'

import { showIn, spaceKeys, type Show } from './helpers'

/**
 * Exhibition sound (docs/background-sound) where it lives, the 3D room: what a visitor is offered
 * before entering and in the menu (BS3), and the editor's panel (BS2). Read-only: the sound comes
 * through the page's own answer, the file from here, and the panel's uploads are answered here.
 * The rules, the file and who may set it: e2e/exhibition-sound.spec.ts.
 */

const FILE = 'https://sound.invalid/room.mp3'
const SOUND: ExhibitionSound = {
  ...DEFAULT_SOUND_SETTINGS,
  url: FILE,
  fileName: 'rain.mp3',
  bytes: 7_130_000,
  durationSec: 21,
  credit: 'Sound: the artist, Rain',
  transcript: 'What the voice says.\nAnd more of it.',
  rightsConfirmedBy: '',
  rightsConfirmedAt: '',
}

const frame = Buffer.alloc(417)
frame.set([0xff, 0xfb, 0x90, 0x00])
const MP3 = Buffer.concat(Array.from({ length: 800 }, () => frame))

// Muted: headless Chrome has no sound card to play on.
test.use({
  launchOptions: {
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  },
})

let show: Show
test.beforeAll(async () => {
  show = await showIn(spaceKeys()[0])
})

/** The show with (or without) a sound. Returns how many times its file was asked for. */
async function withSound(page: Page, sound: ExhibitionSound | null) {
  const asked = { times: 0 }
  await page.addInitScript(() => {
    localStorage.setItem(
      'cookie-consent',
      JSON.stringify({ analytics: false, timestamp: new Date(0).toISOString() }),
    )
    // The room's sound is made by the page, outside the document: kept here to look at.
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement) Object.assign(window, { roomSound: this })
      return play.call(this)
    }
  })
  await page.route('**/api/exhibitions/by-url/**', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), exhibitionSound: sound } })
  })
  await page.route(FILE, (route) => {
    asked.times++
    return route.fulfill({
      contentType: 'audio/mpeg',
      headers: { 'access-control-allow-origin': '*' },
      body: MP3,
    })
  })
  return asked
}

const playing = (page: Page) =>
  page.evaluate(() => {
    const { roomSound } = window as unknown as { roomSound?: HTMLAudioElement }
    return roomSound ? !roomSound.paused : false
  })

const offer = (page: Page) => page.getByRole('dialog', { name: 'Listen while you visit' })
const menuSwitch = (page: Page) => page.getByRole('menuitemcheckbox', { name: 'Exhibition sound' })
const openMenu = (page: Page) => page.getByRole('button', { name: 'Menu', exact: true }).click()

test.describe('a visitor', () => {
  test('is offered it switched off; Enter leaves it off, and nothing is downloaded', async ({
    page,
  }) => {
    const asked = await withSound(page, SOUND)
    await page.goto(show.path)
    await expect(offer(page)).toBeVisible({ timeout: 180_000 })
    await expect(offer(page).getByRole('switch', { name: 'Exhibition sound' })).not.toBeChecked()
    await expect(offer(page).getByText('Sound: the artist, Rain')).toBeVisible()
    await expect(page.getByText('Sound & Video')).toHaveCount(0)

    await offer(page).getByRole('button', { name: 'Enter the exhibition' }).click()
    await expect(offer(page)).toHaveCount(0)
    await openMenu(page)
    await expect(menuSwitch(page)).not.toBeChecked()
    // Whose it is, there too (owner, 2026-12-11).
    await expect(menuSwitch(page)).toContainText('Sound: the artist, Rain')
    expect(asked.times).toBe(0)
    expect(await playing(page)).toBe(false)

    // The credit and the transcript, at the end of About.
    await page.getByRole('menuitem', { name: 'About this exhibition' }).click()
    const about = page.getByRole('dialog', { name: 'About this exhibition' })
    await expect(about.getByText('Sound: the artist, Rain')).toBeVisible()
    await expect(about.getByText('And more of it.')).toBeVisible()
  })

  test('switches it on before entering, off and on in the menu; gone on leaving', async ({
    page,
  }) => {
    const asked = await withSound(page, SOUND)
    await page.goto(show.path)
    await offer(page).waitFor({ timeout: 180_000 })
    await offer(page).getByRole('switch', { name: 'Exhibition sound' }).click()
    expect(asked.times).toBe(0)
    // × enters with the switch as it is.
    await offer(page).getByRole('button', { name: 'Close' }).click()
    await expect.poll(() => playing(page)).toBe(true)
    expect(asked.times).toBeGreaterThan(0)

    await openMenu(page)
    await expect(menuSwitch(page)).toBeChecked()
    await menuSwitch(page).click()
    await expect(menuSwitch(page)).not.toBeChecked()
    await expect.poll(() => playing(page)).toBe(false)
    await menuSwitch(page).click()
    await expect.poll(() => playing(page)).toBe(true)

    await page.getByRole('menuitem', { name: 'Leave exhibition' }).click()
    await page.waitForURL('**/exhibitions', { timeout: 60_000 })
    await expect.poll(() => playing(page)).toBe(false)
  })

  test('begins again with them, when they walk to the exit and stay', async ({ page }) => {
    await withSound(page, SOUND)
    await page.goto(show.path)
    await offer(page).waitFor({ timeout: 180_000 })
    await offer(page).getByRole('switch', { name: 'Exhibition sound' }).click()
    await offer(page).getByRole('button', { name: 'Enter the exhibition' }).click()
    const at = () =>
      page.evaluate(
        () => (window as unknown as { roomSound: HTMLAudioElement }).roomSound.currentTime,
      )
    await expect.poll(at, { timeout: 30_000 }).toBeGreaterThan(5)

    // Back out of the door they came in by.
    const leave = page.getByRole('dialog', { name: 'Leave the exhibition?' })
    await page.keyboard.down('s')
    await expect(leave).toBeVisible({ timeout: 30_000 })
    await page.keyboard.up('s')
    const before = await at()
    await leave.getByRole('button', { name: 'Stay' }).click()
    await expect.poll(at, { intervals: [200] }).toBeLessThan(before)
    expect(await playing(page)).toBe(true)
  })

  test('without one, the room is as it was', async ({ page }) => {
    await withSound(page, null)
    await page.goto(show.path)
    await expect(page.locator('canvas')).toBeVisible({ timeout: 180_000 })
    await page.waitForTimeout(5000)
    await expect(offer(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await openMenu(page)
    await expect(page.getByRole('menuitem', { name: 'Leave exhibition' })).toBeVisible()
    await expect(menuSwitch(page)).toHaveCount(0)
  })
})

test.describe('the editor’s panel', () => {
  test.use({ storageState: 'e2e/.auth/artist.json' })

  const openPanel = async (page: Page) => {
    await page.goto(show.path.replace(/\/visit$/, '/edit'))
    const tool = page
      .getByRole('navigation', { name: 'Editor tools' })
      .getByRole('button', { name: 'Sound', exact: true })
    await tool.click({ timeout: 180_000 })
    return page.getByRole('complementary', { name: 'Exhibition sound' })
  }

  test('no file, a refused one, uploading, then the file and its settings', async ({ page }) => {
    await withSound(page, null)
    let finish = () => {}
    const arrived = new Promise<void>((resolve) => (finish = resolve))
    const sent: Record<string, unknown>[] = []
    await page.route('**/api/exhibitions/*/background-sound', async (route) => {
      const body = route.request().postDataJSON()
      sent.push(body)
      return route.fulfill({
        json:
          body.type === 'request-upload'
            ? { presignedUrl: '/put-the-sound-here', key: 'a-key', contentType: 'audio/mpeg' }
            : { sound: SOUND },
      })
    })
    await page.route('**/put-the-sound-here', async (route) => {
      await arrived
      await route.fulfill({ status: 200, body: '' })
    })
    const saved: unknown[] = []
    await page.route(/\/api\/exhibitions\/[^/]+$/, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback()
      saved.push(route.request().postDataJSON())
      return route.fulfill({ json: {} })
    })

    const panel = await openPanel(page)
    const choose = panel.getByRole('button', { name: 'Choose a file' })
    await expect(choose).toBeDisabled()
    await expect(panel.getByRole('button', { name: 'Save' })).toHaveCount(0)
    // It needs both: the rights confirmed, and whose sound it is.
    await panel.getByRole('checkbox').check()
    await expect(choose).toBeDisabled()
    await panel.getByLabel('Credit').fill('Sound: the artist, Rain')
    await expect(choose).toBeEnabled()

    const input = panel.getByLabel('Sound file')
    const wav = Buffer.from('RIFF0000WAVEfmt 0000')
    await input.setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: wav })
    await expect(panel.getByRole('alert')).toContainText('This file type can’t be used.')
    expect(sent).toEqual([])

    const rain = { name: 'rain.mp3', mimeType: 'audio/mpeg', buffer: MP3 }
    await input.setInputFiles(rain)
    await expect(panel.getByText('rain.mp3')).toBeVisible()
    await panel.getByRole('button', { name: 'Cancel' }).click()
    await expect(choose).toBeVisible()

    await input.setInputFiles(rain)
    finish()
    await expect(panel.getByRole('button', { name: 'Play the preview' })).toBeVisible()
    expect(sent.at(-1)).toMatchObject({
      type: 'complete',
      rights: true,
      credit: 'Sound: the artist, Rain',
      fileName: 'rain.mp3',
    })
    await expect(panel.getByText('6.8 MB')).toBeVisible()

    await panel.getByLabel('Loop').dispatchEvent('click')
    await expect(panel.getByText('Plays once')).toBeVisible()
    // Never saved without its credit.
    await panel.getByLabel('Credit').fill('')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('alert')).toContainText('Add a credit')
    expect(saved).toEqual([])
    await panel.getByLabel('Credit').fill('Voice: the artist')
    await expect(panel.getByRole('alert')).toHaveCount(0)
    await expect(panel.getByText('Unsaved changes')).toBeVisible()
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(panel.getByRole('button', { name: 'Saved' })).toBeVisible()
    expect(saved).toEqual([
      {
        exhibitionSound: {
          ...DEFAULT_SOUND_SETTINGS,
          loop: false,
          credit: 'Voice: the artist',
          transcript: 'What the voice says.\nAnd more of it.',
        },
      },
    ])
  })

  test('Replace asks for the new file’s rights and credit', async ({ page }) => {
    await withSound(page, SOUND)
    const panel = await openPanel(page)
    await panel.getByRole('button', { name: 'Replace' }).click()
    await expect(panel.getByRole('checkbox')).not.toBeChecked()
    await expect(panel.getByRole('button', { name: 'Choose a file' })).toBeDisabled()
    await panel.getByRole('button', { name: 'Keep the current sound' }).click()
    await expect(panel.getByRole('button', { name: 'Play the preview' })).toBeVisible()
  })

  test('Remove… asks first', async ({ page }) => {
    await withSound(page, SOUND)
    const asked: string[] = []
    await page.route('**/api/exhibitions/*/background-sound', (route) => {
      asked.push(route.request().method())
      return route.fulfill({ json: { sound: null } })
    })
    const panel = await openPanel(page)
    await panel.getByRole('button', { name: 'Remove…' }).click()
    const confirm = page.getByRole('dialog', { name: 'Remove the exhibition sound?' })
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    expect(asked).toEqual([])

    await panel.getByRole('button', { name: 'Remove…' }).click()
    await confirm.getByRole('button', { name: 'Remove' }).click()
    await expect(panel.getByRole('button', { name: 'Choose a file' })).toBeVisible()
    expect(asked).toEqual(['DELETE'])
  })
})
