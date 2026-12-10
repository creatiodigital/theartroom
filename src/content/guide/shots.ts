/**
 * The guide's screenshots (docs/artist-guide/README.md "Screenshots taken by a script"). GU2's
 * `pnpm guide:shots` drives the app to each state and saves `public/guide/shots/<id>.webp`; until
 * then the guide shows a gray space with the shot's name (style.md: never a drawing).
 */
export const GUIDE_SHOTS = {
  // Article 0
  'studio-artworks': { name: 'Artworks, your library' },
  'room-draft': { name: 'The room while editing' },
  'room-baked': { name: 'The same view, baked' },
  // Article 3
  'editor-room': { name: 'The 3D editor' },
  'editor-walk': { name: 'Clicking the floor to walk' },
  'editor-look': { name: 'Dragging to look around' },
  'editor-toolbar': { name: 'The toolbar' },
  'editor-exit': { name: 'Exit, top of the toolbar' },
  // Article 4
  'toolbar-hanging': { name: 'The toolbar with Hanging pressed' },
  'room-hanging-walls': { name: 'A wall with a dashed outline' },
  'wall-media-library': { name: 'From library: the Media Library' },
  'wall-helpers': { name: 'Helpers: Snap to align and Person for scale' },
  'wall-size': { name: 'Width, height, the link button and Use image proportions' },
  'wall-save': { name: 'Cancel, Save and Save & close' },
  // Article 10
  'bake-panel': { name: 'The Bake panel' },
  'bake-out-of-date': { name: 'The Bake panel, out of date' },
  'bake-running': { name: 'The bake running in its own tab' },
  'bake-review': { name: 'The baked room, View baked room' },
  'home-mark-ready': { name: 'Home, an exhibition’s menu: Mark ready to publish…' },
} as const satisfies Record<string, { name: string }>

export type GuideShotId = keyof typeof GUIDE_SHOTS

/**
 * The guide's clips: 10–20 s silent loops of a whole task (GU2 for articles 3, 4, 6 and 10; the
 * rest GU6). Until one is recorded, its gray space shows its name.
 */
export const GUIDE_CLIPS = {
  'moving-around': { name: 'Walking through the room' },
  'hanging-works': { name: 'A work added from the library and placed on the wall' },
  baking: { name: 'Baking the room and opening the result' },
} as const satisfies Record<string, { name: string }>

export type GuideClipId = keyof typeof GUIDE_CLIPS

export const isShotId = (id: string): id is GuideShotId => id in GUIDE_SHOTS
export const isClipId = (id: string): id is GuideClipId => id in GUIDE_CLIPS
