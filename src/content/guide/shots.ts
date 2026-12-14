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
  // Article 1
  'studio-menu': { name: 'The studio’s menu' },
  'studio-home': { name: 'Home: your exhibitions' },
  'studio-profile': { name: 'Profile' },
  'studio-sales': { name: 'Print sales' },
  // Article 1b
  'studio-pickup-address': { name: 'Pickup address for originals' },
  'artwork-sell-original': { name: 'Sell as unique piece, in an artwork' },
  'original-price': { name: 'Artwork price, what buyers pay for the original' },
  'original-photos': { name: 'Photos and video: front, back, detail and scale' },
  'original-send': { name: 'Check before you send it, with Send for approval' },
  'original-sent-back': { name: 'An original sent back, with The Art Room’s note' },
  'original-available': { name: 'Available for sale, on an original on sale' },
  // Article 2
  'home-new-exhibition': { name: 'My exhibitions, New exhibition' },
  'new-exhibition-dialog': { name: 'New Exhibition: its title and space' },
  'exhibition-settings': { name: 'Exhibition settings' },
  'exhibition-languages': { name: 'Languages: the second language' },
  // Article 5
  'wall-add-bar': { name: 'The add bar under the wall' },
  'wall-text': { name: 'A new text: its words' },
  'wall-text-look': { name: 'A text’s Look tab' },
  'wall-video': { name: 'A video’s Look tab: Video properties' },
  'wall-sound': { name: 'A sound’s Look tab' },
  'wall-groups': { name: 'Autofocus groups: New group' },
  // Article 6
  'lighting-panel': { name: 'The Lighting panel' },
  'lighting-all-lamps': { name: 'Track lamps: All lamps' },
  'lighting-each-lamp': { name: 'Each lamp: a lamp picked, Turn and Position along the track' },
  'lighting-ceiling': { name: 'Soft light and Ceiling lights' },
  'lighting-window': { name: 'Window: Daylight' },
  'lighting-save': { name: 'Unsaved changes and Save' },
  // Article 7
  'walls-panel': { name: 'Walls & ceiling' },
  'windows-panel': { name: 'Windows' },
  'floor-panel': { name: 'Floor' },
  'benches-panel': { name: 'Benches: a bench switched on' },
  'panels-panel': { name: 'Display panels: a panel switched on' },
  // Article 8
  'artwork-add-object': { name: 'Add artwork: the Object type' },
  'floor-view': { name: 'The Floor plan' },
  'floor-objects': {
    name: 'Your Objects, with an Object ready',
    waits: 'The Guide demo has no Object yet (Q-G18).',
  },
  'floor-pedestal': { name: 'A pedestal on the plan, and its settings' },
  'floor-save': { name: 'Cancel, Save and Save & close on the floor' },
  // Article 9
  'view-panel': { name: 'The View panel' },
  // Exhibition sound
  'sound-upload': { name: 'Exhibition sound, before a file' },
  'sound-settings': { name: 'Volume, Loop, Fade in and Quieter during works' },
  'sound-credit': { name: 'Credit and Transcript' },
  'sound-panel': { name: 'The Exhibition sound panel' },
  // Article 11
  'mark-ready-dialog': { name: 'Mark ready to publish: a message for The Art Room' },
  'home-ready': { name: 'Home: ready to publish, and Back to draft…' },
  'home-live-pending': { name: 'Home: a live show with Pending changes' },
  // Article 12
  'gallerist-artists': { name: 'My artists: View as' },
  'studio-viewing-as': { name: 'The studio, viewing as your artist' },
  'gallerist-permissions': { name: 'What gallerists can do' },
  'editor-locked': { name: 'The 3D editor while someone else edits' },
  // Article 13
  'gallerist-exhibitions': { name: 'Exhibitions: Drafts and Ready to publish' },
  'gallerist-exhibition-status': { name: 'An exhibition: Getting it ready' },
  'gallerist-mark-ready': { name: 'Mark ready to publish, from your pages' },
} as const satisfies Record<string, { name: string; waits?: string }>

export type GuideShotId = keyof typeof GUIDE_SHOTS

/**
 * The guide's clips: 10–20 s silent loops of a whole task (GU2 for articles 3, 4, 6 and 10; the
 * rest GU6). Until one is recorded, its gray space shows its name.
 */
export const GUIDE_CLIPS = {
  'moving-around': { name: 'Walking through the room' },
  'hanging-works': { name: 'A work added from the library and placed on the wall' },
  baking: { name: 'Baking the room and opening the result' },
  lighting: { name: 'Picking a track lamp, turning it, switching it off and on' },
  'text-on-a-wall': { name: 'A text added to a wall, written and placed' },
  'display-panel': { name: 'A display panel switched on, moved and turned' },
} as const satisfies Record<string, { name: string; waits?: string }>

export type GuideClipId = keyof typeof GUIDE_CLIPS

export const isShotId = (id: string): id is GuideShotId => id in GUIDE_SHOTS
export const isClipId = (id: string): id is GuideClipId => id in GUIDE_CLIPS
