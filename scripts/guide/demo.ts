/**
 * The Guide demo's own accounts (docs/artist-guide/README.md, Q-G2): not site data. They exist
 * only for the guide's pictures, their emails can never receive mail (`.invalid`, RFC 2606), and
 * they never publish anything.
 *
 * - `DEMO`: the demo artist, made by `pnpm guide:seed`; `pnpm guide:shots` signs in as them.
 * - `DEMO_GALLERIST`: the gallerist who manages the demo artist, for the gallerist articles (12
 *   and 13). Made (or put back) by the runner before it signs in as them (`ensureDemoGallerist`).
 */
export const DEMO = {
  handler: 'guide-demo',
  name: 'Guide',
  lastName: 'Demo',
  email: 'guide-demo@theartroom.invalid',
} as const

export const DEMO_GALLERIST = {
  handler: 'guide-demo-gallerist',
  // Not "Guide" like the artist: the studio says "signed in as ‹gallerist›… saved to ‹artist›'s account".
  name: 'Demo',
  lastName: 'Gallerist',
  email: 'guide-demo-gallerist@theartroom.invalid',
} as const

export type DemoAccount = typeof DEMO | typeof DEMO_GALLERIST
