/**
 * The Guide demo artist's own identity (docs/artist-guide/README.md, Q-G2): the account
 * `pnpm guide:seed` creates on the dev database and `pnpm guide:shots` signs in as. Not site data:
 * this account exists only for the guide's pictures, its email can never receive mail (`.invalid`,
 * RFC 2606), and it never publishes anything.
 */
export const DEMO = {
  handler: 'guide-demo',
  name: 'Guide',
  lastName: 'Demo',
  email: 'guide-demo@theartroom.invalid',
} as const
