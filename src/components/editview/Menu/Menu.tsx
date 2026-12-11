'use client'

import { useId } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { Icon } from '@phosphor-icons/react'
import c from 'classnames'

import { isBakedSpace } from '@/lib/bake/bakedSpaces'
import { RoomLanguageSwitch } from '@/components/exhibitions/RoomLanguageSwitch/RoomLanguageSwitch'
import { Button } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'
import { FURNITURE_PANEL_ENABLED } from '@/components/scene/spaces/objects/Bench/benchSettings'
import {
  showLightingPanel,
  hideLightingPanel,
  showPanelsPanel,
  hidePanelsPanel,
  showFurniturePanel,
  hideFurniturePanel,
  showFloorPanel,
  hideFloorPanel,
  showCameraPanel,
  hideCameraPanel,
  showWallCeilingPanel,
  hideWallCeilingPanel,
  showWindowsPanel,
  hideWindowsPanel,
  showSoundPanel,
  hideSoundPanel,
  showBakePanel,
  hideBakePanel,
  showHelpPanel,
  hideHelpPanel,
  setHelpTopic,
} from '@/redux/slices/dashboardSlice'
import { showFloorView } from '@/redux/slices/floorSlice'
import { hidePlaceholders, showPlaceholders } from '@/redux/slices/sceneSlice'
import { resetWallView } from '@/redux/slices/wallViewSlice'
import type { RootState } from '@/redux/store'

import { EditingPill } from './EditingPill'
import { HANGING_ON_TOOLTIP, TOOLBAR_TOOLS } from './editorTools'
import styles from './Menu.module.scss'

type ToolProps = {
  label: string
  /** Today's tooltip: the longer description (editor3d.md: tooltips can stay). */
  tooltip: string
  icon: Icon
  onClick: () => void
  /** Its panel is open (or, for Spots, the placeholders are shown). Omitted: not a toggle. */
  pressed?: boolean
}

/** One toolbar tool: the icon with its label under it (editor3d.md "Toolbar"). */
const Tool = ({ label, tooltip, icon: ToolIcon, onClick, pressed }: ToolProps) => (
  <Tooltip label={tooltip} placement="right" fullWidth>
    <Button
      variant="bare"
      font="dashboard"
      className={styles.tool}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <ToolIcon size={22} weight={pressed ? 'fill' : 'light'} aria-hidden />
      <span className={styles.toolLabel}>{label}</span>
    </Button>
  </Tooltip>
)

export const Menu = () => {
  const dispatch = useDispatch()

  const isPlaceholdersShown = useSelector((state: RootState) => state.scene.isPlaceholdersShown)
  const isLightingPanelOpen = useSelector((state: RootState) => state.dashboard.isLightingPanelOpen)
  const isPanelsPanelOpen = useSelector((state: RootState) => state.dashboard.isPanelsPanelOpen)
  const isFurniturePanelOpen = useSelector(
    (state: RootState) => state.dashboard.isFurniturePanelOpen,
  )
  const isFloorPanelOpen = useSelector((state: RootState) => state.dashboard.isFloorPanelOpen)
  const isCameraPanelOpen = useSelector((state: RootState) => state.dashboard.isCameraPanelOpen)

  const isWallCeilingPanelOpen = useSelector(
    (state: RootState) => state.dashboard.isWallCeilingPanelOpen,
  )
  const isWindowsPanelOpen = useSelector((state: RootState) => state.dashboard.isWindowsPanelOpen)
  const isSoundPanelOpen = useSelector((state: RootState) => state.dashboard.isSoundPanelOpen)
  const isBakePanelOpen = useSelector((state: RootState) => state.dashboard.isBakePanelOpen)
  const isArtworkPanelOpen = useSelector((state: RootState) => state.dashboard.isArtworkPanelOpen)
  const isHelpPanelOpen = useSelector((state: RootState) => state.dashboard.isHelpPanelOpen)
  // A tool panel on the right: the language preview waits beside it.
  const anyPanelOpen =
    isLightingPanelOpen ||
    isPanelsPanelOpen ||
    isFurniturePanelOpen ||
    isFloorPanelOpen ||
    isCameraPanelOpen ||
    isWallCeilingPanelOpen ||
    isWindowsPanelOpen ||
    isSoundPanelOpen ||
    isBakePanelOpen ||
    isArtworkPanelOpen ||
    isHelpPanelOpen
  const spaceId = useSelector((state: RootState) => state.exhibition.spaceId)

  // Owner, 2026-12-04: everyone in the editor bakes a baked space (the server decides when).
  const showBake = isBakedSpace(spaceId)

  const togglePlaceholders = () => {
    if (isPlaceholdersShown) {
      dispatch(hidePlaceholders())
    } else {
      dispatch(showPlaceholders())
      dispatch(setHelpTopic('hanging'))
    }
  }

  const toggleLightingPanel = () => {
    if (isLightingPanelOpen) {
      dispatch(hideLightingPanel())
    } else {
      // Close other panels first
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())

      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showLightingPanel())
    }
  }

  const toggleFloorPanel = () => {
    if (isFloorPanelOpen) {
      dispatch(hideFloorPanel())
    } else {
      // Close other panels first
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())

      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showFloorPanel())
    }
  }

  const toggleCameraPanel = () => {
    if (isCameraPanelOpen) {
      dispatch(hideCameraPanel())
    } else {
      // Close other panels first
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())

      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showCameraPanel())
    }
  }

  const toggleWallCeilingPanel = () => {
    if (isWallCeilingPanelOpen) {
      dispatch(hideWallCeilingPanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())

      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showWallCeilingPanel())
    }
  }

  const togglePanelsPanel = () => {
    if (isPanelsPanelOpen) {
      dispatch(hidePanelsPanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())

      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showPanelsPanel())
    }
  }

  const toggleWindowsPanel = () => {
    if (isWindowsPanelOpen) {
      dispatch(hideWindowsPanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())

      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showWindowsPanel())
    }
  }

  const toggleFurniturePanel = () => {
    if (isFurniturePanelOpen) {
      dispatch(hideFurniturePanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showFurniturePanel())
    }
  }

  const toggleSoundPanel = () => {
    if (isSoundPanelOpen) {
      dispatch(hideSoundPanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isBakePanelOpen) dispatch(hideBakePanel())
      dispatch(showSoundPanel())
    }
  }

  const toggleBakePanel = () => {
    if (isBakePanelOpen) {
      dispatch(hideBakePanel())
    } else {
      if (isLightingPanelOpen) dispatch(hideLightingPanel())
      if (isFloorPanelOpen) dispatch(hideFloorPanel())
      if (isCameraPanelOpen) dispatch(hideCameraPanel())
      if (isWallCeilingPanelOpen) dispatch(hideWallCeilingPanel())
      if (isPanelsPanelOpen) dispatch(hidePanelsPanel())
      if (isWindowsPanelOpen) dispatch(hideWindowsPanel())
      if (isFurniturePanelOpen) dispatch(hideFurniturePanel())
      if (isSoundPanelOpen) dispatch(hideSoundPanel())
      dispatch(showBakePanel())
    }
  }

  const handleClose = () => {
    // Reset wallView state to prevent stale data when switching exhibitions
    dispatch(resetWallView())
    // Navigate to dashboard
    window.location.href = '/dashboard'
  }

  const roomCaptionId = useId()

  return (
    <>
      {/* Q139 (d): the room's camera skips a wheel or a press inside `[data-panel-overlay]`
          (MainCamera), as on the panels and the visitor's RoomMenu: the wheel scrolls the toolbar
          when it overflows (Q138) instead of walking the room, and a drag from it doesn't turn it. */}
      <nav aria-label="Editor tools" className={styles.toolbar} data-panel-overlay>
        <Tool {...TOOLBAR_TOOLS.exit} onClick={handleClose} />
        {/* Was "Spots" (owner, 2026-11-13: not clear). The dashed outlines of the walls where works
            hang; double-clicking one opens that wall to arrange it. */}
        <Tool
          {...TOOLBAR_TOOLS.hanging}
          tooltip={isPlaceholdersShown ? HANGING_ON_TOOLTIP : TOOLBAR_TOOLS.hanging.tooltip}
          pressed={isPlaceholdersShown}
          onClick={() => togglePlaceholders()}
        />
        {/* docs/objects O6: the floor's plan, to place Objects and pedestals. */}
        <Tool
          {...TOOLBAR_TOOLS['floor-plan']}
          onClick={() => dispatch(showFloorView({ room: 0 }))}
        />
        <span aria-hidden className={styles.divider} />
        <div role="group" aria-labelledby={roomCaptionId} className={styles.group}>
          <span id={roomCaptionId} className={styles.caption}>
            Room
          </span>
          <Tool
            {...TOOLBAR_TOOLS.lighting}
            pressed={isLightingPanelOpen}
            onClick={toggleLightingPanel}
          />
          <Tool
            {...TOOLBAR_TOOLS.walls}
            pressed={isWallCeilingPanelOpen}
            onClick={toggleWallCeilingPanel}
          />
          <Tool
            {...TOOLBAR_TOOLS.windows}
            pressed={isWindowsPanelOpen}
            onClick={toggleWindowsPanel}
          />
          {/* AR-161 (spec rule 3): a baked space has one floor — there, the panel sets only the
              boards' size and placement (AR-163). */}
          <Tool {...TOOLBAR_TOOLS.floor} pressed={isFloorPanelOpen} onClick={toggleFloorPanel} />
          {FURNITURE_PANEL_ENABLED && (
            <Tool
              {...TOOLBAR_TOOLS.benches}
              pressed={isFurniturePanelOpen}
              onClick={toggleFurniturePanel}
            />
          )}
          <Tool {...TOOLBAR_TOOLS.panels} pressed={isPanelsPanelOpen} onClick={togglePanelsPanel} />
          <Tool
            {...TOOLBAR_TOOLS['exhibition-sound']}
            pressed={isSoundPanelOpen}
            onClick={toggleSoundPanel}
          />
        </div>
        <span aria-hidden className={styles.divider} />
        <Tool {...TOOLBAR_TOOLS.view} pressed={isCameraPanelOpen} onClick={toggleCameraPanel} />
        {showBake && (
          <Tool {...TOOLBAR_TOOLS.bake} pressed={isBakePanelOpen} onClick={toggleBakePanel} />
        )}
        <span aria-hidden className={styles.divider} />
        {/* docs/artist-guide GU3: opening Help closes the open panel (the slice), as any tool. */}
        <Tool
          {...TOOLBAR_TOOLS.help}
          pressed={isHelpPanelOpen}
          onClick={() => dispatch(isHelpPanelOpen ? hideHelpPanel() : showHelpPanel())}
        />
      </nav>
      <EditingPill />
      {/* AR-182: the 3D view's English | second-language preview (README, answers 2026-11-14): the whole room
          in the second language, untranslated texts in English. Editors only, even while visitors
          don't see the switch; never saved; the editor opens in English. */}
      <div
        className={c(styles.languageSwitch, anyPanelOpen && styles.languageSwitchBesidePanel)}
        data-panel-overlay
      >
        <RoomLanguageSwitch tone="editor" />
      </div>
    </>
  )
}

export default Menu
