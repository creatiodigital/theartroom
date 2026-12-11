import { createSlice, type PayloadAction } from '@reduxjs/toolkit'

import { createDashboardState } from '@/factories/dashboardFactory'
import type { GuideHelpTopic } from '@/content/guide/types'
import type { TDashboardState, TSpaceOption } from '@/types/dashboard'

// The 3D editor's panels open one at a time (editor3d.md; questions.md Q139 h). The toolbar's
// toggles close each other (Menu); the Artwork panel and a tool panel share the same place, so
// opening one closes the other here, whichever opens it (the room's double click on a work
// dispatches `showArtworkPanel`). Display only: the panels' edits stay in the store, unsaved.
const closeToolPanels = (state: TDashboardState) => {
  state.isLightingPanelOpen = false
  state.isFloorPanelOpen = false
  state.isCameraPanelOpen = false
  state.isWallCeilingPanelOpen = false
  state.isWindowsPanelOpen = false
  state.isPanelsPanelOpen = false
  state.isFurniturePanelOpen = false
  state.isSoundPanelOpen = false
  state.isBakePanelOpen = false
  state.isHelpPanelOpen = false
}

// A panel opening takes the Help panel's place (they share it) and becomes what Help explains
// (docs/artist-guide GU3: "the panel you used last").
const openPanel = (state: TDashboardState, topic: GuideHelpTopic) => {
  state.isArtworkPanelOpen = false
  state.isHelpPanelOpen = false
  state.helpTopic = topic
}

const dashboardSlice = createSlice({
  name: 'dashboard',
  initialState: createDashboardState(),
  reducers: {
    showEditMode: (state: TDashboardState) => {
      state.isEditMode = true
    },
    hideEditMode: (state: TDashboardState) => {
      state.isEditMode = false
    },
    showArtworkPanel: (state: TDashboardState) => {
      closeToolPanels(state)
      state.helpTopic = 'artwork'
      state.isArtworkPanelOpen = true
    },
    hideArtworkPanel: (state: TDashboardState) => {
      state.isArtworkPanelOpen = false
    },
    openArtworkModal: (state: TDashboardState) => {
      state.isArtworkModalOpen = true
    },
    closeArtworkModal: (state: TDashboardState) => {
      state.isArtworkModalOpen = false
    },
    showLightingPanel: (state: TDashboardState) => {
      openPanel(state, 'lighting')
      state.isLightingPanelOpen = true
    },
    hideLightingPanel: (state: TDashboardState) => {
      state.isLightingPanelOpen = false
    },
    showFloorPanel: (state: TDashboardState) => {
      openPanel(state, 'floor')
      state.isFloorPanelOpen = true
    },
    hideFloorPanel: (state: TDashboardState) => {
      state.isFloorPanelOpen = false
    },
    showCameraPanel: (state: TDashboardState) => {
      openPanel(state, 'view')
      state.isCameraPanelOpen = true
    },
    hideCameraPanel: (state: TDashboardState) => {
      state.isCameraPanelOpen = false
    },

    showWallCeilingPanel: (state: TDashboardState) => {
      openPanel(state, 'walls')
      state.isWallCeilingPanelOpen = true
    },
    hideWallCeilingPanel: (state: TDashboardState) => {
      state.isWallCeilingPanelOpen = false
    },
    showWindowsPanel: (state: TDashboardState) => {
      openPanel(state, 'windows')
      state.isWindowsPanelOpen = true
    },
    hideWindowsPanel: (state: TDashboardState) => {
      state.isWindowsPanelOpen = false
    },
    showPanelsPanel: (state: TDashboardState) => {
      openPanel(state, 'panels')
      state.isPanelsPanelOpen = true
    },
    hidePanelsPanel: (state: TDashboardState) => {
      state.isPanelsPanelOpen = false
    },
    showFurniturePanel: (state: TDashboardState) => {
      openPanel(state, 'benches')
      state.isFurniturePanelOpen = true
    },
    hideFurniturePanel: (state: TDashboardState) => {
      state.isFurniturePanelOpen = false
    },
    showSoundPanel: (state: TDashboardState) => {
      openPanel(state, 'sound')
      state.isSoundPanelOpen = true
    },
    hideSoundPanel: (state: TDashboardState) => {
      state.isSoundPanelOpen = false
    },
    showBakePanel: (state: TDashboardState) => {
      openPanel(state, 'bake')
      state.isBakePanelOpen = true
    },
    hideBakePanel: (state: TDashboardState) => {
      state.isBakePanelOpen = false
    },
    // docs/artist-guide GU3: Help takes the place of whatever panel is open.
    showHelpPanel: (state: TDashboardState) => {
      closeToolPanels(state)
      state.isArtworkPanelOpen = false
      state.isHelpPanelOpen = true
    },
    hideHelpPanel: (state: TDashboardState) => {
      state.isHelpPanelOpen = false
    },
    // A tool that opens no panel (Hanging) is still what Help explains next.
    setHelpTopic: (state: TDashboardState, action: PayloadAction<GuideHelpTopic>) => {
      state.helpTopic = action.payload
    },
    setEditingArtwork: (state: TDashboardState, action: PayloadAction<boolean>) => {
      state.isEditingArtwork = action.payload
    },
    selectSpace: (state: TDashboardState, action: PayloadAction<TSpaceOption>) => {
      state.selectedSpace = action.payload
    },
  },
})

export const {
  showEditMode,
  hideEditMode,
  showArtworkPanel,
  hideArtworkPanel,
  openArtworkModal,
  closeArtworkModal,
  showPanelsPanel,
  hidePanelsPanel,
  showFurniturePanel,
  hideFurniturePanel,
  showLightingPanel,
  hideLightingPanel,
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
  setEditingArtwork,
  selectSpace,
} = dashboardSlice.actions

export default dashboardSlice.reducer
