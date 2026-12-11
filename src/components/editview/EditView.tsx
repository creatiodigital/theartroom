'use client'

import { useDispatch, useSelector } from 'react-redux'

import { ArtworkPanel } from '@/components/editview/ArtworkPanel'
import { BakePanel } from '@/components/editview/BakePanel'
import { CameraPanel } from '@/components/editview/CameraPanel'
import { FirstVisitCard } from '@/components/editview/FirstVisitCard'
import { FloorPanel } from '@/components/editview/FloorPanel'
import { FurniturePanel } from '@/components/editview/FurniturePanel'
import { HelpPanel } from '@/components/editview/HelpPanel'
import { LightingPanel } from '@/components/editview/LightingPanel'
import { PanelsPanel } from '@/components/editview/PanelsPanel'
import { SoundPanel } from '@/components/editview/SoundPanel'
import WallCeilingPanel from '@/components/editview/WallCeilingPanel/WallCeilingPanel'
import { WindowsPanel } from '@/components/editview/WindowsPanel'
import { ExitPrompt } from '@/components/exhibitions/ExitPrompt'
import { useArtworkRereadOnReturn } from '@/hooks/artworkReread'
import { FloorFrame } from '@/components/floorview/FloorFrame'
import { Scene } from '@/components/scene'
import { WallView } from '@/components/wallview'
import { declineExit } from '@/redux/slices/sceneSlice'
import { resetWallView } from '@/redux/slices/wallViewSlice'
import type { RootState } from '@/redux/store'

import { Menu } from './Menu'

function EditView() {
  const dispatch = useDispatch()
  // Works opened in the studio by "Edit artwork" are re-read when this tab is back (Q153).
  useArtworkRereadOnReturn()
  const isWallView: boolean = useSelector((state: RootState) => state.wallView.isWallView)
  // The Floor view (docs/objects O6) keeps this scene as its live 3D: the tools step aside.
  const isFloorView: boolean = useSelector((state: RootState) => state.floor.isFloorView)
  const isArtworkPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isArtworkPanelOpen,
  )
  const isLightingPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isLightingPanelOpen,
  )
  const isPanelsPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isPanelsPanelOpen,
  )
  const isFurniturePanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isFurniturePanelOpen,
  )
  const isFloorPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isFloorPanelOpen,
  )
  const isCameraPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isCameraPanelOpen,
  )

  const isWallCeilingPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isWallCeilingPanelOpen,
  )
  const isWindowsPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isWindowsPanelOpen,
  )
  const isSoundPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isSoundPanelOpen,
  )
  const isBakePanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isBakePanelOpen,
  )
  const isHelpPanelOpen: boolean = useSelector(
    (state: RootState) => state.dashboard.isHelpPanelOpen,
  )

  // The scene mounts `ExitTrigger` here exactly as it does for a visitor, so
  // walking to the end of the entrance corridor raises the prompt in the editor
  // too. The dialog has to be rendered alongside it: `MainCamera` freezes the
  // camera for as long as `isExitPromptOpen` is set, and only this dialog
  // clears it — without it the artist reaches the corridor and simply stops.
  const isExitPromptOpen: boolean = useSelector((state: RootState) => state.scene.isExitPromptOpen)
  const exitPromptSource = useSelector((state: RootState) => state.scene.exitPromptSource)

  // Leaving the editor means the same thing here as it does on `Menu`'s close
  // button: back to the dashboard, wall view reset so the next exhibition does
  // not open onto stale state.
  const leave = () => {
    dispatch(resetWallView())
    window.location.href = '/dashboard'
  }

  return (
    <>
      {!isWallView && (
        <div>
          {!isFloorView && <Menu />}
          <FloorFrame active={isFloorView}>
            <Scene fill={isFloorView} />
          </FloorFrame>
          {!isFloorView && (
            <>
              {isArtworkPanelOpen && <ArtworkPanel />}
              {isLightingPanelOpen && <LightingPanel />}
              {isPanelsPanelOpen && <PanelsPanel />}
              {isFurniturePanelOpen && <FurniturePanel />}
              {isFloorPanelOpen && <FloorPanel />}
              {isCameraPanelOpen && <CameraPanel />}

              {isWallCeilingPanelOpen && <WallCeilingPanel />}
              {isWindowsPanelOpen && <WindowsPanel />}
              {isSoundPanelOpen && <SoundPanel />}
              {isBakePanelOpen && <BakePanel />}
              {isHelpPanelOpen && <HelpPanel />}
              {/* docs/artist-guide GU3: once per browser, until closed. */}
              <FirstVisitCard />
            </>
          )}

          <ExitPrompt
            open={isExitPromptOpen}
            restartsAtEntrance={exitPromptSource === 'walk'}
            onLeave={leave}
            onCancel={() => dispatch(declineExit())}
          />
        </div>
      )}
      {isWallView && <WallView />}
    </>
  )
}

export default EditView
