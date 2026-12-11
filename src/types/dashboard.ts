import type { GuideHelpTopic } from '@/content/guide/types'

export type TSpaceOption = {
  label: string
  value: 'paris' | string
}

export type TDashboardState = {
  isEditMode: boolean
  isArtworkPanelOpen: boolean
  isArtworkModalOpen: boolean
  isLightingPanelOpen: boolean
  isFloorPanelOpen: boolean
  isCameraPanelOpen: boolean

  isWallCeilingPanelOpen: boolean
  isWindowsPanelOpen: boolean
  isPanelsPanelOpen: boolean
  isFurniturePanelOpen: boolean
  /** The exhibition's sound (docs/background-sound). */
  isSoundPanelOpen: boolean
  isBakePanelOpen: boolean
  /** The editor's Help panel (docs/artist-guide GU3). */
  isHelpPanelOpen: boolean
  /** What the Help panel explains: the panel or tool used last, else the editor in general. */
  helpTopic: GuideHelpTopic
  isEditingArtwork: boolean
  selectedSpace: TSpaceOption
}
