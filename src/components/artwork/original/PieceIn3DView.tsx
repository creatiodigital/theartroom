'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'

import { Button } from '@/components/ui/Button'

import type { PieceIn3D } from './pieceIn3D'
import styles from './RealSize.module.scss'

/** Client-only and loaded on demand: three.js arrives only where a piece is shown in 3D. */
const PieceViewer = dynamic(() => import('./PieceViewer'), { ssr: false })

/** The 3D view filling its box, with Reset view; one line instead when it can't be drawn. */
export function PieceIn3DView({ piece, inRoom }: { piece: PieceIn3D; inRoom?: boolean }) {
  const [resetKey, setResetKey] = useState(0)
  const [failed, setFailed] = useState(false)
  if (failed) return <p className={styles.failed}>The 3D view couldn’t be loaded.</p>
  return (
    <div className={styles.three}>
      <PieceViewer
        piece={piece}
        inRoom={inRoom}
        resetKey={resetKey}
        className={styles.viewer}
        onError={() => setFailed(true)}
      />
      <Button
        variant="bare"
        label="Reset view"
        className={styles.reset}
        onClick={() => setResetKey((key) => key + 1)}
      />
    </div>
  )
}
