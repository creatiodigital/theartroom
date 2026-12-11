'use client'

import { useGLTF } from '@react-three/drei'
import { useState } from 'react'
import { useSelector } from 'react-redux'
import { Mesh } from 'three'

import { WALL_ADD_TOOLS } from '@/components/editview/Menu/editorTools'
import { Button } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'
import { getSpaceConfig, type SpaceKey } from '@/components/scene/constants'
import { useBoundingData } from '@/components/wallview/hooks/useBoundingData'
import { useCreateArtwork } from '@/components/wallview/hooks/useCreateArtwork'
import { useAddExistingArtwork } from '@/components/wallview/hooks/useAddExistingArtwork'
import { MediaLibrary } from '@/components/wallview/MediaLibrary'
import type { RootState } from '@/redux/store'

import styles from './CreatePanel.module.scss'
import { spaceGltfUrl } from '@/components/scene/spaceAsset'

// The five things to add, in today's order, with today's tooltips (wallview.md §2: the name
// under each icon is new). The list is shared with the guide (editorTools.ts).
const ADD_ITEMS = (['image', 'text', 'shape', 'video', 'sound'] as const).map((type) => ({
  type,
  ...WALL_ADD_TOOLS[type],
}))
const LIBRARY = WALL_ADD_TOOLS['from-library']
const LibraryIcon = LIBRARY.icon

export const CreatePanel = () => {
  const [showMediaLibrary, setShowMediaLibrary] = useState(false)

  // Use exhibition spaceId to load the correct GLB for this exhibition
  const spaceId = useSelector((state: RootState) => state.exhibition.spaceId) as SpaceKey | null
  const currentWallId = useSelector((state: RootState) => state.wallView.currentWallId)
  const gltfPath = spaceGltfUrl(getSpaceConfig(spaceId || 'paris').gltfPath)
  const { nodes } = useGLTF(gltfPath) as unknown as {
    nodes: Record<string, Mesh>
  }

  const boundingData = useBoundingData(nodes as Record<string, Mesh>, currentWallId)

  const { handleCreateArtwork } = useCreateArtwork(boundingData!)
  const { handleAddExistingArtwork, duplicateError, clearDuplicateError } =
    useAddExistingArtwork(boundingData)

  const handleArtworkDragStart = (e: React.DragEvent, artworkType: string) => {
    e.dataTransfer.setData('artworkType', artworkType)
  }

  const handleClickExistingArtwork = (artwork: {
    id: string
    name: string
    artworkType: string
  }) => {
    handleAddExistingArtwork(artwork.id)
  }

  return (
    <>
      {showMediaLibrary && (
        <MediaLibrary
          onClose={() => {
            clearDuplicateError()
            setShowMediaLibrary(false)
          }}
          onClickArtwork={handleClickExistingArtwork}
          duplicateError={duplicateError}
        />
      )}
      {/* Like the panels: a click here doesn't deselect (Wall.tsx), so an item it adds stays
          selected (questions.md Q146 c). A drag onto the wall is no click. */}
      <div className={styles.panel} data-no-deselect="true">
        <nav aria-label="Add to the wall" className={styles.bar}>
          <Tooltip label={LIBRARY.tooltip} placement="top" offset={16}>
            <Button
              variant="bare"
              font="dashboard"
              className={styles.library}
              onClick={() => setShowMediaLibrary(!showMediaLibrary)}
            >
              <LibraryIcon size={20} weight="light" aria-hidden />
              {LIBRARY.label}
            </Button>
          </Tooltip>
          <span aria-hidden className={styles.divider} />
          {ADD_ITEMS.map(({ type, label, icon: AddIcon, tooltip }) => (
            <Tooltip key={type} label={tooltip} placement="top" offset={16}>
              <Button
                variant="bare"
                font="dashboard"
                className={styles.add}
                onClick={() => handleCreateArtwork(type)}
                draggable
                onDragStart={(e) => handleArtworkDragStart(e, type)}
              >
                <AddIcon size={20} weight="light" aria-hidden />
                <span className={styles.addLabel}>{label}</span>
              </Button>
            </Tooltip>
          ))}
        </nav>
        <p className={styles.hint}>
          Click to add in the middle of the wall, or drag onto the wall.
        </p>
      </div>
    </>
  )
}

export default CreatePanel
