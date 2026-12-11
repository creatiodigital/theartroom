import { randomUUID } from 'node:crypto'

import { test, expect, type APIRequestContext } from '@playwright/test'

import { RoomSoundPlayer } from '@/components/exhibitions/view/ExhibitionSound/soundPlayer'
import {
  DEFAULT_SOUND_SETTINGS,
  EXHIBITION_SOUND_MAX_BYTES,
  SOUND_CREDIT_MAX,
  exhibitionSoundOf,
  roomSoundOf,
  soundFileName,
  soundSettingsOf,
  soundTextTooLong,
  soundTime,
  soundTooBig,
  type ExhibitionSound,
  type RoomSound,
} from '@/lib/exhibitionSound'
import { readSoundFile, sniffSound } from '@/lib/exhibitionSound/soundFile'
import { buildExhibitionSnapshot } from '@/lib/exhibitionSnapshot'
import prisma from '@/lib/prisma'
import { deleteFromR2, exhibitionSoundFolder, extractR2KeyFromUrl, getR2ObjectSize } from '@/lib/r2'

import { fixtures } from './fixtures'
import {
  makeExhibition,
  setupGalleristFixture,
  signInAsGallerist,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { r2Reachable, R2_BLOCKED_REASON } from './r2-reachable'

/**
 * Exhibition sound (docs/background-sound): its rules, what a file really is, the visitor's
 * player, who may set it, and that visitors only ever get the published one. No 3D room here: the
 * panel and the visitor's window are in e2e-3d/exhibition-sound.spec.ts.
 */

/* ------------------------------------- made files ------------------------------------- */

/** One silent MP3 frame: MPEG 1 Layer III, 128 kbps, 44.1 kHz. */
const mp3Frame = () => {
  const frame = Buffer.alloc(417)
  frame.set([0xff, 0xfb, 0x90, 0x00])
  return frame
}
const mp3 = (frames: number) => Buffer.concat(Array.from({ length: frames }, mp3Frame))
const id3 = (size: number) =>
  Buffer.concat([
    Buffer.from('ID3'),
    Buffer.from([4, 0, 0, 0, 0, (size >> 7) & 0x7f, size & 0x7f]),
    Buffer.alloc(size),
  ])

const box = (type: string, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(8 + body.length)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}
const u32 = (...values: number[]) => {
  const out = Buffer.alloc(values.length * 4)
  values.forEach((value, i) => out.writeUInt32BE(value, i * 4))
  return out
}
const track = (kind: string, codec: string) =>
  box(
    'trak',
    box(
      'mdia',
      box('hdlr', u32(0, 0), Buffer.from(kind), u32(0, 0, 0)),
      box('minf', box('stbl', box('stsd', u32(0, 1), box(codec, Buffer.alloc(28))))),
    ),
  )
const mp4 = (...tracks: Buffer[]) =>
  Buffer.concat([
    box('ftyp', Buffer.from('M4A '), u32(0)),
    // Twelve and a half seconds, at 1000 units each.
    box('moov', box('mvhd', u32(0, 0, 0, 1000, 12_500)), ...tracks),
    box('mdat', Buffer.alloc(64)),
  ])

const read = (bytes: Buffer) => readSoundFile(new Uint8Array(bytes))

/* --------------------------------------- rules --------------------------------------- */

test.describe('the sound', () => {
  test('starts quiet, looping, fading in, and quieter under the works', () => {
    expect(DEFAULT_SOUND_SETTINGS).toMatchObject({
      volume: 0.4,
      loop: true,
      fadeInSec: 3,
      duckDuringWorks: true,
    })
    expect(EXHIBITION_SOUND_MAX_BYTES).toBe(40 * 1024 * 1024)
  })

  test('settings out of range, or wrong, are put right', () => {
    expect(
      soundSettingsOf({ volume: 3, fadeInSec: -2, loop: 'yes', credit: '  A\n song ' }),
    ).toEqual({ ...DEFAULT_SOUND_SETTINGS, volume: 1, fadeInSec: 0, credit: 'A song' })
    expect(soundSettingsOf(null)).toEqual(DEFAULT_SOUND_SETTINGS)
    expect(soundTextTooLong(soundSettingsOf({ credit: 'x'.repeat(SOUND_CREDIT_MAX) }))).toBe(false)
    expect(soundTextTooLong(soundSettingsOf({ credit: 'x'.repeat(SOUND_CREDIT_MAX + 1) }))).toBe(
      true,
    )
  })

  test('a visitor’s copy never says whose file it was or who confirmed the rights', () => {
    const stored = {
      ...DEFAULT_SOUND_SETTINGS,
      url: 'https://files.example/sound.mp3',
      durationSec: 252,
      fileName: 'private name.mp3',
      bytes: 7_000_000,
      rightsConfirmedBy: 'someone',
      rightsConfirmedAt: '2026-12-11T10:00:00Z',
    }
    expect(exhibitionSoundOf(stored)).toEqual(stored)
    expect(Object.keys(roomSoundOf(stored)!).sort()).toEqual(
      [...Object.keys(DEFAULT_SOUND_SETTINGS), 'durationSec', 'url'].sort(),
    )
    for (const none of [null, undefined, {}, [], 'x', { url: '' }]) {
      expect(roomSoundOf(none)).toBeNull()
      expect(exhibitionSoundOf(none)).toBeNull()
    }
  })

  test('its words', () => {
    expect(soundTooBig(52 * 1024 * 1024).error).toBe('This file is 52 MB. The limit is 40 MB.')
    // Just over never reads as the limit itself.
    expect(soundTooBig(EXHIBITION_SOUND_MAX_BYTES + 1).error).toContain('40.1 MB')
    expect(soundTime(252)).toBe('4:12')
    expect(soundTime(3725)).toBe('1:02:05')
    expect(soundFileName('C:\\music\\rain "1".mp3')).toBe('rain 1.mp3')
  })
})

test.describe('what a file really is', () => {
  test('an MP3, with or without its tags, and how long', () => {
    for (const file of [mp3(1000), Buffer.concat([id3(300), mp3(1000)])]) {
      expect(sniffSound(new Uint8Array(file.subarray(0, 4096)))).toBe('mp3')
      const sound = read(file)
      expect(sound?.format).toBe('mp3')
      expect(sound?.durationSec).toBeCloseTo((1000 * 1152) / 44_100, 3)
    }
  })

  test('an M4A with AAC, and how long', () => {
    expect(read(mp4(track('soun', 'mp4a')))).toEqual({ format: 'm4a', durationSec: 12.5 })
  })

  test('anything else is refused, whatever its name says', () => {
    const others = {
      wav: Buffer.from('RIFF0000WAVEfmt 00000000'),
      ogg: Buffer.from('OggS000000000000000000'),
      flac: Buffer.from('fLaC000000000000000000'),
      page: Buffer.from('<!doctype html><html><body></body></html>'),
      'a tag and nothing after': Buffer.concat([id3(40), Buffer.from('<script>alert(1)</script>')]),
      'a video': mp4(track('vide', 'avc1'), track('soun', 'mp4a')),
      'an M4A in Apple Lossless': mp4(track('soun', 'alac')),
      'an MP4 cut short': mp4(track('soun', 'mp4a')).subarray(0, 40),
      nothing: Buffer.alloc(0),
    }
    for (const [name, bytes] of Object.entries(others)) expect(read(bytes), name).toBeNull()
  })
})

/* ------------------------------------- the player ------------------------------------- */

test.describe('the visitor’s player', () => {
  const sound: RoomSound = {
    ...DEFAULT_SOUND_SETTINGS,
    url: 'https://files.example/sound.mp3',
    durationSec: 60,
  }

  /** A browser's audio, as the player uses it: what was made, what plays, and at what level. */
  function browser({ refuses = false } = {}) {
    const audio = {
      preload: '',
      crossOrigin: '',
      loop: false,
      src: '',
      paused: true,
      currentTime: 0,
      volume: 1,
      onended: null as (() => void) | null,
      onerror: null as (() => void) | null,
      play: () => {
        if (refuses) return Promise.reject(new Error('NotAllowedError'))
        audio.paused = false
        return Promise.resolve()
      },
      pause: () => {
        audio.paused = true
      },
      removeAttribute: () => {
        audio.src = ''
      },
      load: () => {},
    }
    const level = { target: 0, seconds: 0 }
    const gain = {
      gain: {
        value: 0,
        cancelScheduledValues: () => {},
        setValueAtTime: (value: number) => Object.assign(level, { target: value, seconds: 0 }),
        linearRampToValueAtTime: (value: number, at: number) =>
          Object.assign(level, { target: value, seconds: at }),
      },
      connect: () => {},
    }
    const made = { audio: 0 }
    const context = {
      currentTime: 0,
      destination: {},
      createGain: () => gain,
      createMediaElementSource: () => ({ connect: () => {} }),
      resume: () => Promise.resolve(),
      close: () => Promise.resolve(),
    }
    return {
      audio,
      level,
      made,
      environment: {
        createAudio: () => {
          made.audio++
          return audio as unknown as HTMLAudioElement
        },
        createContext: () => context as unknown as AudioContext,
      },
    }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

  test('nothing is made, or downloaded, until the visitor turns it on', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    player.setDucked(true)
    player.setDucked(false)
    player.setHidden(true)
    player.setHidden(false)
    await tick()
    expect(b.made.audio).toBe(0)

    player.start()
    expect(b.made.audio).toBe(1)
    expect(b.audio.preload).toBe('none')
    expect(b.audio.loop).toBe(true)
  })

  test('it fades in to its volume, goes down to a quarter under a work, and back', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    player.start()
    expect(b.level.target).toBe(0)
    await tick()
    expect(b.level).toEqual({ target: 0.4, seconds: 3 })

    player.setDucked(true)
    expect(b.level.target).toBeCloseTo(0.1)
    player.setDucked(false)
    expect(b.level.target).toBeCloseTo(0.4)
  })

  test('with Quieter during works off, it keeps its volume', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(
      { ...sound, duckDuringWorks: false },
      () => {},
      b.environment,
    )
    player.start()
    await tick()
    player.setDucked(true)
    expect(b.level.target).toBeCloseTo(0.4)
  })

  test('it pauses while the tab is hidden, and comes back only if it was on', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    player.start()
    await tick()
    player.setHidden(true)
    expect(b.audio.paused).toBe(true)
    player.setHidden(false)
    await tick()
    expect(b.audio.paused).toBe(false)

    player.stop()
    expect(b.level.target).toBe(0)
    await expect.poll(() => b.audio.paused).toBe(true)
    player.setHidden(true)
    player.setHidden(false)
    await tick()
    expect(b.audio.paused).toBe(true)
  })

  test('turned off and on again at once, it keeps playing', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    player.start()
    await tick()
    player.stop()
    player.start()
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(b.audio.paused).toBe(false)
  })

  test('a visitor who begins again at the entrance hears it from its start', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    // Never turned on: nothing to start.
    expect(player.startOver()).toBe(false)
    expect(b.made.audio).toBe(0)

    player.start()
    await tick()
    b.audio.currentTime = 42
    expect(player.startOver()).toBe(true)
    await expect.poll(() => b.audio.currentTime).toBe(0)
    expect(b.audio.paused).toBe(false)
    await tick()
    expect(b.level).toEqual({ target: 0.4, seconds: 3 })

    // Turned off by them: it stays off, and starts from the beginning next time.
    player.stop()
    b.audio.currentTime = 42
    expect(player.startOver()).toBe(false)
    expect(b.audio.paused).toBe(true)
    expect(b.audio.currentTime).toBe(0)
  })

  test('a voice that had come to its end plays again from the entrance', async () => {
    const b = browser()
    const player = new RoomSoundPlayer({ ...sound, loop: false }, () => {}, b.environment)
    player.start()
    await tick()
    b.audio.currentTime = 60
    b.audio.paused = true
    b.audio.onended?.()
    expect(player.startOver()).toBe(true)
    await tick()
    expect(b.audio.currentTime).toBe(0)
    expect(b.audio.paused).toBe(false)
  })

  test('its switch goes off when it ends, or can’t be played', async () => {
    let stopped = 0
    const ends = browser()
    const voice = new RoomSoundPlayer({ ...sound, loop: false }, () => stopped++, ends.environment)
    voice.start()
    await tick()
    expect(ends.audio.loop).toBe(false)
    ends.audio.onended?.()
    expect(stopped).toBe(1)

    const refuses = browser({ refuses: true })
    new RoomSoundPlayer(sound, () => stopped++, refuses.environment).start()
    await tick()
    expect(stopped).toBe(2)
  })

  test('leaving stops it, and its download', async () => {
    const b = browser()
    const player = new RoomSoundPlayer(sound, () => {}, b.environment)
    player.start()
    await tick()
    player.dispose()
    expect(b.audio.paused).toBe(true)
    expect(b.audio.src).toBe('')
  })
})

/* ------------------------------------- the server ------------------------------------- */

const tag = () => `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
const route = (id: string) => `/api/exhibitions/${id}/background-sound`
const ask = (request: APIRequestContext, id: string, data: Record<string, unknown>) =>
  request.post(route(id), { data })
const CREDIT = 'Music: Rain, by the artist'
const asking = {
  type: 'request-upload',
  format: 'mp3',
  fileSize: 1000,
  rights: true,
  credit: CREDIT,
}

const stored = async (id: string) =>
  exhibitionSoundOf(
    (
      await prisma.exhibition.findUniqueOrThrow({
        where: { id },
        select: { exhibitionSound: true },
      })
    ).exhibitionSound,
  )

const record = (over: Partial<ExhibitionSound> = {}): ExhibitionSound => ({
  ...DEFAULT_SOUND_SETTINGS,
  url: 'https://files.example/draft.mp3',
  durationSec: 60,
  fileName: 'draft.mp3',
  bytes: 1000,
  rightsConfirmedBy: 'the-artist-account',
  rightsConfirmedAt: '2026-12-11T10:00:00.000Z',
  ...over,
})

/** A show of the signed-in test artist's, deleted afterwards. */
async function withShow(
  data: Record<string, unknown>,
  run: (show: { id: string; url: string; userId: string }) => Promise<void>,
) {
  const owner = await prisma.user.findUniqueOrThrow({
    where: { handler: fixtures.artistSlug },
    select: { id: true, handler: true },
  })
  const { id } = await makeExhibition(owner.id, owner.handler, `sound-${tag()}`)
  try {
    const { url } = await prisma.exhibition.update({
      where: { id },
      data,
      select: { url: true },
    })
    await run({ id, url, userId: owner.id })
  } finally {
    await prisma.auditEvent.deleteMany({ where: { recordId: id } })
    await prisma.editLock.deleteMany({ where: { recordId: id } })
    await prisma.exhibition.deleteMany({ where: { id } })
  }
}

test.describe('the draft stays the draft', () => {
  test('the snapshot visitors get holds the sound, never who confirmed it', async () => {
    await withShow({ exhibitionSound: record() }, async ({ id }) => {
      const snapshot = await buildExhibitionSnapshot(id)
      const text = JSON.stringify(snapshot)
      expect(text).toContain('https://files.example/draft.mp3')
      expect(text).not.toContain('the-artist-account')
      expect(text).not.toContain('rightsConfirmed')
    })
  })

  test('an anonymous visitor gets the published sound, and nothing of the draft’s', async ({
    request,
  }) => {
    const published = roomSoundOf(record({ url: 'https://files.example/published.mp3' }))
    await withShow(
      {
        published: true,
        spacePublished: true,
        exhibitionSound: record(),
        publishedSnapshot: { exhibition: { exhibitionSound: published }, artworks: [] },
      },
      async ({ id, url, userId }) => {
        const room = await (await request.get(`/api/exhibitions/by-url/${url}`)).json()
        expect(room.exhibitionSound).toEqual(published)

        for (const path of [
          `/api/exhibitions/by-url/${url}`,
          `/api/exhibitions/${id}`,
          `/api/exhibitions?userId=${userId}`,
        ]) {
          const text = await (await request.get(path)).text()
          expect(text, path).not.toContain('draft.mp3')
          expect(text, path).not.toContain('rightsConfirmed')
        }
      },
    )
  })

  test('published with no sound: the draft’s isn’t heard', async ({ request }) => {
    await withShow(
      {
        published: true,
        spacePublished: true,
        exhibitionSound: record(),
        publishedSnapshot: { exhibition: {}, artworks: [] },
      },
      async ({ url }) => {
        const room = await (await request.get(`/api/exhibitions/by-url/${url}`)).json()
        expect(room.exhibitionSound).toBeNull()
      },
    )
  })
})

test.describe('who may set it', () => {
  test('nobody signed out', async ({ request }) => {
    await withShow({}, async ({ id }) => {
      expect((await ask(request, id, asking)).status()).toBe(401)
      expect((await request.delete(route(id))).status()).toBe(401)
    })
  })

  let fx: GalleristFixture | undefined
  test.afterAll(() => teardownGalleristFixture(fx))

  test('not another artist; a gallerist, only for an artist of theirs', async ({
    browser,
    playwright,
    baseURL,
  }) => {
    fx = await setupGalleristFixture()
    const artist = await playwright.request.newContext({
      baseURL,
      storageState: 'e2e/.auth/artist.json',
    })
    expect((await ask(artist, fx.outsideExhibitionId, asking)).status()).toBe(403)
    expect((await artist.delete(route(fx.outsideExhibitionId))).status()).toBe(403)
    await artist.dispose()

    const gallerist = await signInAsGallerist(browser, baseURL!, fx)
    try {
      await viewAs(gallerist.request, fx.managedId)
      const taken = await ask(gallerist.request, fx.managedExhibitionId, asking)
      expect(taken.status(), await taken.text()).toBe(200)
      expect((await ask(gallerist.request, fx.outsideExhibitionId, asking)).status()).toBe(403)
    } finally {
      await gallerist.close()
    }
  })
})

test.describe('the artist’s own', () => {
  test.use({ storageState: 'e2e/.auth/artist.json' })

  test('an upload is refused without the rights, of another type, or too big', async ({
    request,
  }) => {
    await withShow({}, async ({ id }) => {
      const refused = async (change: Record<string, unknown>, words: RegExp) => {
        const response = await ask(request, id, { ...asking, ...change })
        expect(response.status()).toBe(400)
        expect((await response.json()).error).toMatch(words)
      }
      await refused({ rights: false }, /Confirm/)
      await refused({ rights: undefined }, /Confirm/)
      // Never without saying whose it is (owner, 2026-12-11: no copyright issues).
      for (const credit of [undefined, null, '', '   ', 42]) await refused({ credit }, /credit/)
      await refused({ credit: 'x'.repeat(SOUND_CREDIT_MAX + 1) }, /credit is too long/)
      await refused({ format: 'wav' }, /file type/)
      await refused({ format: 'constructor' }, /file type/)
      await refused({ fileSize: EXHIBITION_SOUND_MAX_BYTES + 1 }, /limit is 40 MB/)
      await refused({ fileSize: 0 }, /empty/)

      // A key this route didn't make, for this exhibition.
      for (const key of [
        `${exhibitionSoundFolder('another')}${randomUUID()}.mp3`,
        `${exhibitionSoundFolder(id)}../../x.mp3`,
        `${exhibitionSoundFolder(id)}${randomUUID()}.html`,
      ]) {
        const response = await ask(request, id, {
          type: 'complete',
          rights: true,
          credit: CREDIT,
          key,
        })
        expect(response.status(), key).toBe(400)
      }
      expect(await stored(id)).toBeNull()
    })
  })

  test('Save keeps the settings, and only the settings', async ({ request }) => {
    await withShow({ exhibitionSound: record() }, async ({ id }) => {
      const save = (exhibitionSound: unknown) =>
        request.put(`/api/exhibitions/${id}`, { data: { exhibitionSound } })
      const saved = await save({
        volume: 0.7,
        loop: false,
        credit: 'Voice: the artist',
        url: 'https://elsewhere.example/bad.mp3',
        rightsConfirmedBy: 'someone else',
      })
      expect(saved.status()).toBe(200)
      expect(await stored(id)).toEqual(
        record({ volume: 0.7, loop: false, credit: 'Voice: the artist' }),
      )
      expect((await save({ credit: 'x'.repeat(SOUND_CREDIT_MAX + 1) })).status()).toBe(400)
      for (const credit of [undefined, '', '  ']) {
        expect((await save({ volume: 1, credit })).status()).toBe(400)
      }
      expect((await stored(id))?.volume).toBe(0.7)
    })
    // No sound: nothing to set.
    await withShow({}, async ({ id }) => {
      const response = await request.put(`/api/exhibitions/${id}`, {
        data: { exhibitionSound: { volume: 1, url: 'https://elsewhere.example/bad.mp3' } },
      })
      expect(response.status()).toBe(409)
      expect(await stored(id)).toBeNull()
    })
  })

  test('uploaded, replaced and removed: the files that are no longer used are deleted', async ({
    request,
  }) => {
    test.skip(!(await r2Reachable()), R2_BLOCKED_REASON)
    test.setTimeout(120_000)
    const left = new Set<string>()
    const there = async (url: string) => (await getR2ObjectSize(extractR2KeyFromUrl(url)!)) !== null

    const upload = async (id: string, bytes: Buffer, fileName = 'rain.mp3', credit = CREDIT) => {
      const asked = await ask(request, id, { ...asking, fileSize: bytes.length, credit })
      expect(asked.status(), await asked.text()).toBe(200)
      const { presignedUrl, key, contentType } = await asked.json()
      const put = await fetch(presignedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: new Uint8Array(bytes),
      })
      expect(put.ok).toBe(true)
      const done = await ask(request, id, {
        type: 'complete',
        key,
        fileName,
        rights: true,
        credit,
      })
      const body = await done.json()
      if (body.sound) left.add(body.sound.url)
      return { status: done.status(), body, key: key as string }
    }

    try {
      await withShow({ published: true }, async ({ id, userId }) => {
        // Not really an MP3: refused, and not left behind.
        const wrong = await upload(id, Buffer.from('RIFF0000WAVEfmt 0000'))
        expect(wrong.status).toBe(422)
        expect(await getR2ObjectSize(wrong.key)).toBeNull()

        const first = await upload(id, mp3(200))
        expect(first.status, JSON.stringify(first.body)).toBe(200)
        const one = (await stored(id))!
        expect(one).toMatchObject({
          ...DEFAULT_SOUND_SETTINGS,
          credit: CREDIT,
          fileName: 'rain.mp3',
          bytes: 200 * 417,
          rightsConfirmedBy: userId,
        })
        expect(one.durationSec).toBeCloseTo((200 * 1152) / 44_100, 2)
        expect(Date.now() - Date.parse(one.rightsConfirmedAt)).toBeLessThan(60_000)
        // As any edit of a live room: it waits for the next publish.
        const row = await prisma.exhibition.findUniqueOrThrow({ where: { id } })
        expect(row.hasPendingChanges).toBe(true)

        // Visitors are listening to it: replaced in the draft, its file stays until they aren't.
        await prisma.exhibition.update({
          where: { id },
          data: { publishedSnapshot: { exhibition: { exhibitionSound: roomSoundOf(one) } } },
        })
        await request.put(`/api/exhibitions/${id}`, {
          data: { exhibitionSound: { volume: 0.2, credit: CREDIT } },
        })
        const second = await upload(id, mp3(300), 'again.mp3', 'Music: another song, by someone')
        expect(second.status).toBe(200)
        const two = (await stored(id))!
        // The settings stay; the credit and the rights are the new file's own.
        expect(two.volume).toBe(0.2)
        expect(two.credit).toBe('Music: another song, by someone')
        expect(Date.parse(two.rightsConfirmedAt)).toBeGreaterThan(Date.parse(one.rightsConfirmedAt))
        expect(await there(one.url)).toBe(true)

        // Nobody hears the second: replaced, it goes.
        const third = await upload(id, mp3(100))
        expect(third.status).toBe(200)
        expect(await there(two.url)).toBe(false)

        expect((await request.delete(route(id))).status()).toBe(200)
        expect(await stored(id)).toBeNull()
        expect(await there(third.body.sound.url)).toBe(false)
        expect(await there(one.url)).toBe(true)
      })
    } finally {
      for (const url of left) await deleteFromR2(url).catch(() => {})
    }
  })
})
