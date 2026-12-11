import {
  Armchair,
  ArrowLeft,
  Camera,
  Columns,
  Cube,
  Cylinder,
  FolderSimplePlus,
  FrameCorners,
  GridFour,
  Image as ImageIcon,
  Lightbulb,
  PaintRoller,
  Question,
  Rows,
  Shapes,
  SpeakerHigh,
  TextT,
  VideoCamera,
  Waveform,
} from '@phosphor-icons/react/dist/ssr'
import type { Icon } from '@phosphor-icons/react'

/**
 * The editor's tools as people see them: the 3D editor's toolbar (`Menu`) and the wall view's
 * add bar (`CreatePanel`) read their labels, icons and tooltips from here, and so does the guide
 * (`<Tool id="…" />`, docs/artist-guide). A rename here reaches the guide by itself.
 *
 * The SSR icon entry: the guide's pages are server components, and these icons render the same
 * in the client toolbar.
 */
export type EditorTool = {
  label: string
  icon: Icon
  /** The tooltip. */
  tooltip: string
}

/** The 3D editor's toolbar, top to bottom. */
export const TOOLBAR_TOOLS = {
  exit: { label: 'Exit', icon: ArrowLeft, tooltip: 'Back to dashboard' },
  // Was "Spots" (owner, 2026-11-13: not clear). The dashed outlines of the walls where works hang;
  // double-clicking one opens that wall to arrange it. The tooltip while on: `HANGING_ON_TOOLTIP`.
  hanging: {
    label: 'Hanging',
    icon: FrameCorners,
    tooltip: 'Show the hanging walls, to arrange the works on them',
  },
  'floor-plan': {
    label: 'Floor plan',
    icon: Cylinder,
    tooltip: 'Place Objects and pedestals on the floor',
  },
  lighting: { label: 'Lighting', icon: Lightbulb, tooltip: 'Lighting controls' },
  walls: { label: 'Walls', icon: PaintRoller, tooltip: 'Walls and ceiling' },
  windows: { label: 'Windows', icon: GridFour, tooltip: 'Windows and radiators' },
  floor: { label: 'Floor', icon: Rows, tooltip: 'Floor controls' },
  benches: { label: 'Benches', icon: Armchair, tooltip: 'Furniture' },
  panels: { label: 'Panels', icon: Columns, tooltip: 'Display panels' },
  // One sound for the whole exhibition (docs/background-sound), not the wall view's sound works:
  // its own id (theirs is `sound`) and its own icon, so the two never look alike.
  'exhibition-sound': { label: 'Sound', icon: Waveform, tooltip: 'Exhibition sound' },
  view: { label: 'View', icon: Camera, tooltip: 'Camera controls' },
  bake: { label: 'Bake', icon: Cube, tooltip: 'Baked lighting' },
  // docs/artist-guide GU3: tips for the panel used last, and the way into the guide.
  help: { label: 'Help', icon: Question, tooltip: 'Tips for what you’re doing, and the guide' },
} as const satisfies Record<string, EditorTool>

export const HANGING_ON_TOOLTIP =
  'Hide the hanging walls. Double-click an outlined wall to arrange its works'

/** The wall view's add bar, left to right: From library, then the five things to create. */
export const WALL_ADD_TOOLS = {
  'from-library': {
    label: 'From library',
    icon: FolderSimplePlus,
    tooltip: 'Add artwork from your library',
  },
  image: {
    label: 'Image',
    icon: ImageIcon,
    tooltip:
      'Click to create image in the middle of the wall, or drag and drop anywhere on the wall',
  },
  text: {
    label: 'Text',
    icon: TextT,
    tooltip:
      'Click to create text in the middle of the wall, or drag and drop anywhere on the wall',
  },
  shape: {
    label: 'Shape',
    icon: Shapes,
    tooltip: 'Click to create a decorative shape, or drag and drop anywhere on the wall',
  },
  video: {
    label: 'Video',
    icon: VideoCamera,
    tooltip:
      'Click to create video in the middle of the wall, or drag and drop anywhere on the wall',
  },
  sound: {
    label: 'Sound',
    icon: SpeakerHigh,
    tooltip:
      'Click to create sound in the middle of the wall, or drag and drop anywhere on the wall',
  },
} as const satisfies Record<string, EditorTool>

export type ToolbarToolId = keyof typeof TOOLBAR_TOOLS
export type WallAddToolId = keyof typeof WALL_ADD_TOOLS
export type EditorToolId = ToolbarToolId | WallAddToolId

/** Every tool the guide can name, by id. */
export const EDITOR_TOOLS: Record<EditorToolId, EditorTool> = {
  ...TOOLBAR_TOOLS,
  ...WALL_ADD_TOOLS,
}
