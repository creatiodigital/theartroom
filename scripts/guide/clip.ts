import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'

import type { BrowserContext, CDPSession, Page } from '@playwright/test'

/**
 * Recording a clip for `pnpm guide:clips` (docs/artist-guide/README.md "Clips, recorded by a
 * script"): the page's own frames while a task runs (Chrome's screencast, on the real GPU), a
 * cursor drawn into the page only while recording, then a small silent looping H.264 MP4 and its
 * poster under `public/guide/clips/`, made by macOS's own encoder (encode-clip.swift). No words
 * inside the video: its caption is page text.
 */

const ROOT = path.join(__dirname, '..', '..')
export const CLIPS_DIR = path.join(ROOT, 'public', 'guide', 'clips')
export const CLIP_DATA_FILE = path.join(ROOT, 'src', 'content', 'guide', 'clipData.json')
const WORK_DIR = path.join(ROOT, 'test-results', 'guide', 'clips')
const ENCODER_SOURCE = path.join(__dirname, 'encode-clip.swift')
const ENCODER = path.join(ROOT, 'test-results', 'guide', 'bin', 'encode-clip')

const FPS = 30
/** The editor at its own size (1440 × 900): the room moves, so a sharper picture costs too much. */
const CLIP_WIDTH = 1440
/** About 4 MB for 15 s; the page loads a clip only when it is played. */
const BIT_RATE = 2_000_000

export type ClipData = {
  width: number
  height: number
  /** Its length, rounded to whole seconds ("The whole task in 18 seconds"). */
  seconds: number
  /** Changes with the video: the page asks for `?v=` so a re-recording is never served stale. */
  v: string
}

// ── The cursor ───────────────────────────────────────────────────────────────

/**
 * A visible cursor in the recorded pages (headless Chrome draws none): an arrow that follows the
 * mouse, and a ring on each press. Added to the recording's own context only.
 */
export async function showCursor(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const install = () => {
      const style = document.createElement('style')
      style.textContent = `
        #guide-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
          width: 22px; height: 22px; transform: translate(-100px, -100px); }
        #guide-cursor svg { display: block; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
        .guide-press { position: fixed; z-index: 2147483646; pointer-events: none; width: 36px;
          height: 36px; margin: -18px 0 0 -18px; border-radius: 50%; border: 2px solid #fff;
          background: rgba(26,26,26,.25); animation: guide-press .5s ease-out forwards; }
        @keyframes guide-press { from { transform: scale(.4); opacity: 1 } to { transform: scale(1.2); opacity: 0 } }`
      document.head.appendChild(style)
      const cursor = document.createElement('div')
      cursor.id = 'guide-cursor'
      cursor.innerHTML =
        '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.2 14 L10 20.5 L12.6 19.4 L9.8 13 L15.5 13 Z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
      document.documentElement.appendChild(cursor)
      const place = (e: MouseEvent) => {
        cursor.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`
      }
      window.addEventListener('mousemove', place, true)
      window.addEventListener(
        'mousedown',
        (e) => {
          place(e)
          const ring = document.createElement('div')
          ring.className = 'guide-press'
          ring.style.left = `${e.clientX}px`
          ring.style.top = `${e.clientY}px`
          document.documentElement.appendChild(ring)
          setTimeout(() => ring.remove(), 600)
        },
        true,
      )
    }
    if (document.head) install()
    else document.addEventListener('DOMContentLoaded', install)
  })
}

type Point = { x: number; y: number }

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/**
 * The mouse at a calm, human pace: each move glides over `ms` with an ease, one step a frame, so
 * the drawn cursor travels instead of jumping.
 */
export class Hand {
  private at: Point = { x: 720, y: 30 }

  constructor(private page: Page) {}

  /** Puts the mouse somewhere at once (before recording starts). */
  async place(to: Point): Promise<void> {
    await this.page.mouse.move(to.x, to.y)
    this.at = to
  }

  async move(to: Point, ms = 700): Promise<void> {
    const from = this.at
    const steps = Math.max(2, Math.round(ms / 16))
    for (let i = 1; i <= steps; i++) {
      const k = ease(i / steps)
      await this.page.mouse.move(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k)
      await this.page.waitForTimeout(16)
    }
    this.at = to
  }

  async click(at?: Point, { ms = 700, hold = 120 } = {}): Promise<void> {
    if (at) await this.move(at, ms)
    await this.page.mouse.down()
    await this.page.waitForTimeout(hold)
    await this.page.mouse.up()
  }

  async dblclick(at?: Point, ms = 700): Promise<void> {
    if (at) await this.move(at, ms)
    await this.page.mouse.dblclick(this.at.x, this.at.y, { delay: 60 })
  }

  async drag(from: Point, to: Point, ms = 1400): Promise<void> {
    await this.move(from)
    await this.page.mouse.down()
    await this.page.waitForTimeout(150)
    await this.move(to, ms)
    await this.page.waitForTimeout(150)
    await this.page.mouse.up()
  }

  /** The center of a locator's box (the hand moves there and clicks). */
  static async center(locator: {
    boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>
  }): Promise<Point> {
    const box = await locator.boundingBox()
    if (!box) throw new Error('Guide clip: a target is not on screen')
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
}

// ── Recording ────────────────────────────────────────────────────────────────

type Frame = { file: string; t: number }

/**
 * One clip: frames from one or more pages (a task can move to a new tab), each part recorded while
 * its function runs, then joined in order.
 */
export class Recording {
  private parts: { frames: Frame[]; end: number }[] = []
  private dir: string
  private count = 0

  constructor(private id: string) {
    this.dir = path.join(WORK_DIR, id)
    fs.rmSync(this.dir, { recursive: true, force: true })
    fs.mkdirSync(this.dir, { recursive: true })
  }

  /** Records `page` while `task` runs. */
  async part(page: Page, task: () => Promise<void>): Promise<void> {
    const cdp = await page.context().newCDPSession(page)
    const view = page.viewportSize()!
    await fitWindow(page, cdp, view.height)
    const frames: Frame[] = []
    const writes: Promise<void>[] = []
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(this.dir, `${String(++this.count).padStart(5, '0')}.jpg`)
      frames.push({ file, t: metadata.timestamp ?? Date.now() / 1000 })
      writes.push(fs.promises.writeFile(file, Buffer.from(data, 'base64')))
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 92,
      maxWidth: CLIP_WIDTH,
      maxHeight: Math.round((CLIP_WIDTH * view.height) / view.width),
      everyNthFrame: 1,
    })
    try {
      await task()
    } finally {
      const end = Date.now() / 1000
      await cdp.send('Page.stopScreencast').catch(() => {})
      await cdp.detach().catch(() => {})
      await Promise.all(writes)
      if (frames.length === 0) throw new Error(`Guide clip ${this.id}: no frames recorded`)
      this.parts.push({ frames, end: Math.max(end, frames[frames.length - 1].t) })
    }
  }

  /**
   * Writes `public/guide/clips/<id>.mp4`, its poster `<id>.webp` (the frame at `posterAt`
   * seconds) and its entry in `clipData.json`.
   */
  async save({ posterAt = 0 }: { posterAt?: number } = {}): Promise<ClipData> {
    // A constant frame rate: each tick shows the latest frame Chrome sent by then (it sends one
    // only when the screen changes).
    const ticks: string[] = []
    for (const { frames, end } of this.parts) {
      const start = frames[0].t
      const n = Math.max(1, Math.round((end - start) * FPS))
      let i = 0
      for (let k = 0; k < n; k++) {
        const t = start + k / FPS
        while (i + 1 < frames.length && frames[i + 1].t <= t) i++
        ticks.push(frames[i].file)
      }
    }
    const first = await sharp(ticks[0]).metadata()
    const width = CLIP_WIDTH
    // Even, as H.264 needs.
    const height = Math.round((CLIP_WIDTH * first.height!) / first.width! / 2) * 2
    const list = path.join(this.dir, 'frames.txt')
    fs.writeFileSync(list, `${ticks.join('\n')}\n`)

    // Encoded here, then copied: the writer may leave temporary files next to its output.
    const encoded = path.join(this.dir, 'clip.mp4')
    execFileSync(
      encoder(),
      [list, encoded, String(width), String(height), String(FPS), String(BIT_RATE)],
      { stdio: 'inherit' },
    )
    fs.mkdirSync(CLIPS_DIR, { recursive: true })
    const mp4 = path.join(CLIPS_DIR, `${this.id}.mp4`)
    fs.copyFileSync(encoded, mp4)
    const posterFrame = ticks[Math.min(ticks.length - 1, Math.round(posterAt * FPS))]
    const poster = await sharp(posterFrame).resize({ width }).webp({ quality: 86 }).toBuffer()
    fs.writeFileSync(path.join(CLIPS_DIR, `${this.id}.webp`), poster)

    const entry: ClipData = {
      width,
      height,
      seconds: Math.round(ticks.length / FPS),
      v: createHash('sha256').update(fs.readFileSync(mp4)).update(poster).digest('hex').slice(0, 8),
    }
    writeClipData(this.id, entry)
    return entry
  }

  /** Frames at the given seconds, for checking a clip's key moments (test-results only). */
  async keyFrames(seconds: number[]): Promise<string[]> {
    const list = fs.readFileSync(path.join(this.dir, 'frames.txt'), 'utf8').trim().split('\n')
    return seconds.map((s) => list[Math.min(list.length - 1, Math.round(s * FPS))])
  }
}

/**
 * Chrome's screencast sends the window's real drawing area, not the page's emulated size: in this
 * headless Chrome the window's bars take 87 px, so a 900 px page loses its bottom. One frame
 * tells the area's height; the window is then made exactly tall enough for the page.
 */
async function fitWindow(page: Page, cdp: CDPSession, height: number): Promise<void> {
  const shown = new Promise<number>((resolve) =>
    cdp.once('Page.screencastFrame', ({ metadata, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      resolve(Math.round(metadata.deviceHeight))
    }),
  )
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 160 })
  // A repaint, in case the page is holding still.
  await page.evaluate(() => {
    document.documentElement.style.outline = '1px solid transparent'
    requestAnimationFrame(() => (document.documentElement.style.outline = ''))
  })
  const drawn = await shown
  await cdp.send('Page.stopScreencast')
  if (drawn === height) return
  const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setWindowBounds', {
    windowId,
    bounds: { height: (bounds.height ?? height) + height - drawn },
  })
  await page.waitForTimeout(300)
}

/** The encoder, compiled on first use (and again when its source changes). */
function encoder(): string {
  const stale =
    !fs.existsSync(ENCODER) || fs.statSync(ENCODER).mtimeMs < fs.statSync(ENCODER_SOURCE).mtimeMs
  if (stale) {
    fs.mkdirSync(path.dirname(ENCODER), { recursive: true })
    execFileSync('xcrun', ['swiftc', '-O', ENCODER_SOURCE, '-o', ENCODER], { stdio: 'inherit' })
  }
  return ENCODER
}

function writeClipData(id: string, entry: ClipData): void {
  const all: Record<string, ClipData> = fs.existsSync(CLIP_DATA_FILE)
    ? JSON.parse(fs.readFileSync(CLIP_DATA_FILE, 'utf8'))
    : {}
  all[id] = entry
  const sorted = Object.fromEntries(
    Object.keys(all)
      .sort()
      .map((k) => [k, all[k]]),
  )
  fs.writeFileSync(CLIP_DATA_FILE, `${JSON.stringify(sorted, null, 2)}\n`)
}
