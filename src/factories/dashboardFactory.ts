import type { TDashboardState } from '@/types/dashboard'

export const createDashboardState = (): TDashboardState => ({
  isEditMode: false,
  isArtworkPanelOpen: false,
  isArtworkModalOpen: false,
  isLightingPanelOpen: false,
  isFloorPanelOpen: false,
  isCameraPanelOpen: false,

  isWallCeilingPanelOpen: false,
  isWindowsPanelOpen: false,
  isPanelsPanelOpen: false,
  isFurniturePanelOpen: false,
  isSoundPanelOpen: false,
  isBakePanelOpen: false,
  isHelpPanelOpen: false,
  helpTopic: 'editor',
  isEditingArtwork: false,
  selectedSpace: { label: 'Paris', value: 'paris' },
})
