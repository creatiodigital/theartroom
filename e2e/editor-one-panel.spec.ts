import type { UnknownAction } from '@reduxjs/toolkit'
import { test, expect } from '@playwright/test'

import dashboardReducer, {
  hideHelpPanel,
  hideLightingPanel,
  setHelpTopic,
  showArtworkPanel,
  showBakePanel,
  showCameraPanel,
  showFloorPanel,
  showFurniturePanel,
  showHelpPanel,
  showLightingPanel,
  showPanelsPanel,
  showSoundPanel,
  showWallCeilingPanel,
  showWindowsPanel,
} from '../src/redux/slices/dashboardSlice'
import type { TDashboardState } from '../src/types/dashboard'

/**
 * The 3D editor's panels open one at a time (editor3d.md; questions.md Q139 h). The toolbar's
 * toggles close each other (Menu), but the Artwork panel, opened by a double click on a work in
 * the room, sat over an open tool panel in the same place. The store's open flags alone, no WebGL.
 */

type Flag = keyof TDashboardState

const TOOL_PANELS: [string, () => UnknownAction, Flag, TDashboardState['helpTopic']][] = [
  ['Lighting', showLightingPanel, 'isLightingPanelOpen', 'lighting'],
  ['Walls', showWallCeilingPanel, 'isWallCeilingPanelOpen', 'walls'],
  ['Windows', showWindowsPanel, 'isWindowsPanelOpen', 'windows'],
  ['Floor', showFloorPanel, 'isFloorPanelOpen', 'floor'],
  ['Benches', showFurniturePanel, 'isFurniturePanelOpen', 'benches'],
  ['Panels', showPanelsPanel, 'isPanelsPanelOpen', 'panels'],
  ['Sound', showSoundPanel, 'isSoundPanelOpen', 'sound'],
  ['View', showCameraPanel, 'isCameraPanelOpen', 'view'],
  ['Bake', showBakePanel, 'isBakePanelOpen', 'bake'],
]

const after = (...actions: UnknownAction[]): TDashboardState =>
  actions.reduce(dashboardReducer, dashboardReducer(undefined, { type: '@@init' }))

test.describe('3D editor: one panel at a time (Q139 h)', () => {
  for (const [name, show, flag, topic] of TOOL_PANELS) {
    test(`opening the Artwork panel closes ${name}`, () => {
      const state = after(show(), showArtworkPanel())
      expect(state[flag]).toBe(false)
      expect(state.isArtworkPanelOpen).toBe(true)
    })

    test(`opening ${name} closes the Artwork panel`, () => {
      const state = after(showArtworkPanel(), show())
      expect(state.isArtworkPanelOpen).toBe(false)
      expect(state[flag]).toBe(true)
    })

    // docs/artist-guide GU3: Help shares the place, and explains the panel used last.
    test(`Help and ${name} take each other's place; Help then explains ${name}`, () => {
      const helpFirst = after(showHelpPanel(), show())
      expect(helpFirst.isHelpPanelOpen).toBe(false)
      expect(helpFirst[flag]).toBe(true)
      expect(helpFirst.helpTopic).toBe(topic)

      const helpAfter = after(show(), showHelpPanel())
      expect(helpAfter[flag]).toBe(false)
      expect(helpAfter.isHelpPanelOpen).toBe(true)
      expect(helpAfter.helpTopic).toBe(topic)
    })
  }

  test('Help starts on the editor in general; Hanging and the Artwork panel become its topic', () => {
    expect(after().helpTopic).toBe('editor')
    expect(after(setHelpTopic('hanging')).helpTopic).toBe('hanging')
    const artwork = after(showHelpPanel(), showArtworkPanel())
    expect(artwork.isHelpPanelOpen).toBe(false)
    expect(artwork.helpTopic).toBe('artwork')
    const back = after(showArtworkPanel(), showHelpPanel())
    expect(back.isArtworkPanelOpen).toBe(false)
    expect(back.isHelpPanelOpen).toBe(true)
    expect(after(showHelpPanel(), hideHelpPanel()).isHelpPanelOpen).toBe(false)
  })

  test("tool panels don't close each other here (the toolbar does)", () => {
    const state = after(showLightingPanel(), showFloorPanel())
    expect(state.isLightingPanelOpen).toBe(true)
    expect(state.isFloorPanelOpen).toBe(true)
  })

  test('closing a tool panel leaves the Artwork panel open', () => {
    const state = after(showArtworkPanel(), hideLightingPanel())
    expect(state.isArtworkPanelOpen).toBe(true)
  })
})
