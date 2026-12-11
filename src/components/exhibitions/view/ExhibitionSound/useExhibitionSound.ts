'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { RoomSound } from '@/lib/exhibitionSound'

import { RoomSoundPlayer } from './soundPlayer'

/**
 * The exhibition's sound in a visitor's room (docs/background-sound BS3): off when they come in,
 * every time, and theirs to turn on. `null`: this room has none.
 */
export function useExhibitionSound(sound: RoomSound | null) {
  const [on, setOn] = useState(false)
  const player = useRef<RoomSoundPlayer | null>(null)

  useEffect(() => {
    if (!sound) return
    const made = new RoomSoundPlayer(sound, () => setOn(false))
    player.current = made
    const onVisibility = () => made.setHidden(document.hidden)
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      made.dispose()
      player.current = null
      setOn(false)
    }
  }, [sound])

  /** From the visitor's own press: browsers start no sound without one. */
  const set = useCallback((next: boolean) => {
    if (!player.current) return
    if (next) player.current.start()
    else player.current.stop()
    setOn(next)
  }, [])

  /** They begin again at the entrance: from the sound's start, if they were listening. */
  const startOver = useCallback(() => {
    if (player.current?.startOver()) setOn(true)
  }, [])

  const setDucked = useCallback((ducked: boolean) => player.current?.setDucked(ducked), [])

  return useMemo(() => ({ on, set, startOver, setDucked }), [on, set, startOver, setDucked])
}
