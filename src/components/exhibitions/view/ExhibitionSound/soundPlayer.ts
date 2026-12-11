import { SOUND_DUCKED_SHARE, type RoomSound } from '@/lib/exhibitionSound'

/** Turned off, or lowered under a work: quick, but never a click in the ear. */
const SHORT_FADE_SEC = 0.6

/** What the player needs of a browser; tests pass their own. */
export type SoundEnvironment = {
  createAudio: () => HTMLAudioElement
  /** Null where there is no Web Audio: the sound plays without its fades. */
  createContext: () => AudioContext | null
}

const BROWSER: SoundEnvironment = {
  createAudio: () => new Audio(),
  createContext: () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
}

/**
 * The exhibition's sound, for one visit (docs/background-sound BS3). Nothing is downloaded, and
 * nothing is made, until the visitor turns it on (`start`, from their own press: browsers refuse
 * sound that isn't asked for).
 *
 * Its volume goes through Web Audio, not the element's own: an iPhone ignores `audio.volume`.
 */
export class RoomSoundPlayer {
  private audio: HTMLAudioElement | null = null
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  /** The visitor has it on. */
  private on = false
  /** It came to its end by itself (Loop off), with the visitor listening. */
  private ended = false
  private hidden = false
  private ducked = false
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly sound: RoomSound,
    /** It stopped by itself: it ended (Loop off), or it can't be played. */
    private readonly onStopped: () => void,
    private readonly environment: SoundEnvironment = BROWSER,
  ) {}

  /** Plays, fading in: from the visitor's press. */
  start() {
    if (this.on) return
    this.on = true
    this.ended = false
    clearTimeout(this.timer)
    if (!this.audio) this.build()
    this.fadeTo(0, 0)
    this.play(this.sound.fadeInSec)
  }

  /** The visitor turned it off, or left. Turned on again, it carries on where it was. */
  stop() {
    if (!this.on) return
    this.on = false
    this.fadeTo(0, SHORT_FADE_SEC)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.audio?.pause(), SHORT_FADE_SEC * 1000)
  }

  /**
   * The visitor begins again at the entrance (owner, 2026-12-11): so does the sound, from its
   * start, whether it's still playing or had come to its end. Turned off, it stays off, and starts
   * from the beginning when it's turned on. Says whether it plays.
   */
  startOver(): boolean {
    if (!this.audio) return false
    clearTimeout(this.timer)
    if (this.on) {
      // Faded out first: a cut would click.
      this.fadeTo(0, SHORT_FADE_SEC)
      this.timer = setTimeout(() => {
        this.rewind()
        if (this.on) this.play(this.sound.fadeInSec)
      }, SHORT_FADE_SEC * 1000)
      return true
    }
    this.audio.pause()
    this.rewind()
    if (!this.ended) return false
    this.start()
    return true
  }

  /** A work's sound or video is heard: a quarter of the volume, where the artist wants it. */
  setDucked(ducked: boolean) {
    if (this.ducked === ducked) return
    this.ducked = ducked
    if (this.on) this.fadeTo(this.level(), SHORT_FADE_SEC)
  }

  /** The tab is out of sight: paused, and back where it was when it's seen again. */
  setHidden(hidden: boolean) {
    if (this.hidden === hidden) return
    this.hidden = hidden
    if (!this.on) return
    if (hidden) this.audio?.pause()
    else this.play(SHORT_FADE_SEC)
  }

  dispose() {
    this.on = false
    clearTimeout(this.timer)
    if (this.audio) {
      this.audio.onended = null
      this.audio.onerror = null
      this.audio.pause()
      // Stops the download too.
      this.audio.removeAttribute('src')
      this.audio.load()
    }
    this.context?.close().catch(() => {})
    this.audio = null
    this.context = null
    this.gain = null
  }

  private level() {
    const { volume, duckDuringWorks } = this.sound
    return this.ducked && duckDuringWorks ? volume * SOUND_DUCKED_SHARE : volume
  }

  private build() {
    const audio = this.environment.createAudio()
    // Web Audio plays a file from another address (the CDN) only when it's fetched openly.
    audio.crossOrigin = 'anonymous'
    audio.preload = 'none'
    audio.loop = this.sound.loop
    audio.src = this.sound.url
    audio.onended = () => {
      this.ended = true
      this.finished()
    }
    audio.onerror = () => this.finished()
    this.audio = audio

    const context = this.environment.createContext()
    if (!context) return
    const gain = context.createGain()
    gain.gain.value = 0
    context.createMediaElementSource(audio).connect(gain)
    gain.connect(context.destination)
    this.context = context
    this.gain = gain
  }

  private rewind() {
    if (this.audio) this.audio.currentTime = 0
  }

  private play(fadeSec: number) {
    if (!this.audio || this.hidden) return
    this.context?.resume().catch(() => {})
    this.audio.play().then(
      () => {
        if (this.on) this.fadeTo(this.level(), fadeSec)
      },
      () => {
        // Turned off, or out of sight, before it began: not a failure.
        if (this.on && !this.hidden) this.finished()
      },
    )
  }

  private finished() {
    if (!this.on) return
    this.on = false
    this.onStopped()
  }

  private fadeTo(level: number, seconds: number) {
    if (!this.gain || !this.context) {
      if (this.audio) this.audio.volume = level
      return
    }
    const now = this.context.currentTime
    const { gain } = this.gain
    const from = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(seconds > 0 ? from : level, now)
    if (seconds > 0) gain.linearRampToValueAtTime(level, now + seconds)
  }
}
