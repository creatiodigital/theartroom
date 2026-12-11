'use client'

import { useEffect } from 'react'

import { useSceneAudioState } from '@/contexts/SceneAudioContext'

/**
 * Says when a work's sound or video is heard, so the exhibition's own goes quieter
 * (docs/background-sound "Quieter during works"). Inside the room's audio provider; draws nothing.
 */
export const SoundDucking = ({ onChange }: { onChange: (ducked: boolean) => void }) => {
  const { worksPlaying, isMuted } = useSceneAudioState()
  const ducked = worksPlaying && !isMuted

  useEffect(() => {
    onChange(ducked)
  }, [ducked, onChange])

  return null
}
