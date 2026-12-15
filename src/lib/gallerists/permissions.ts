/**
 * Who may do what (docs/gallerists/README.md, "Permission matrix" + "Owner's decisions"). THE one
 * place for these rules: routes, pages and menus ask here, and never re-spell a role check. A first
 * approach that will change as gallerists use it, so change it here.
 *
 * Two ideas carry everything:
 *
 *  1. A ROLE comes from the real, signed-in person, never from the account they view as. An admin
 *     viewing as an artist is still an admin; a gallerist viewing as one of her artists is still a
 *     gallerist. So impersonation changes WHOSE data, never WHAT is allowed. The one exception: an
 *     admin viewing as a gallerist IS her ("sees exactly what the gallerist sees"), so the session
 *     is hers and the role is `gallerist` (lib/impersonation, `session.admin`, `Actor.person`).
 *  2. A gallerist works on her artists by viewing as them (impersonation). That is her one extra
 *     power over an artist: the studio's own checks (requireOwnership, the effective user) then
 *     apply as they do for the artist. What only the admin may do stays admin-only for her.
 *
 * Pure: no session, no database (see ./actor for those), so client code may import it too.
 */

export type Role = 'admin' | 'gallerist' | 'artist'

/** The fields a role is read from: the account's userType and its gallerist status (G1). */
export type RoleSource = {
  userType?: string | null
  galleristStatus?: string | null
}

export function roleOf(user: RoleSource): Role {
  if (user.userType === 'admin' || user.userType === 'superAdmin') return 'admin'
  if (user.galleristStatus === 'active') return 'gallerist'
  return 'artist'
}

/**
 * The matrix, by role. "artist" = an artist on their own account (the studio). A gallerist acting
 * for one of her artists is still `gallerist` here (rule 1). Where the README leaves a point open,
 * the conservative choice, logged under its Questions.
 */
export const PERMISSIONS = {
  /** Gallerist: the artist is created with `managedById = her`. */
  'artist.create': ['admin', 'gallerist'],
  /**
   * A gallerist: her artists' profiles; an artist: their own (Q-G13). Both profile text only (name,
   * last name, handler, biography); see PROFILE_TEXT_FIELDS. Everything else: the admin.
   */
  'artist.update': ['admin', 'gallerist', 'artist'],
  /** Never a gallerist, not even an artist she added (decision 2). */
  'artist.delete': ['admin'],
  /** Not a gallerist: her menu has no Delete (decision 6), and the API refuses it. */
  'exhibition.delete': ['admin', 'artist'],
  /** Not in the matrix; conservative for a gallerist until the owner says otherwise (Questions). */
  'artwork.delete': ['admin', 'artist'],
  /**
   * docs/price-lock P4: a work on sale (lib/artwork/onSale), deleted only by the admin, or unblocked
   * by her so its artist can delete it.
   */
  'artwork.delete-on-sale': ['admin'],
  /**
   * docs/price-lock P1: an OPEN edition on sale, its price per print and open vs limited, and its
   * Unblock. A gallerist for the artists she manages (also viewing as one). Never the artist: she
   * asks (P3).
   */
  'price.change': ['admin', 'gallerist'],
  /**
   * docs/price-lock P1, "emergencies only": a published LIMITED size's price (its size and copies
   * stay frozen, as before), a limited work's switch to open, and every limited Unblock (per size,
   * and `unblock-edition` on a limited work).
   */
  'limited.change': ['admin'],
  /**
   * docs/unique-sales UQ4 (owner, 2026-12-13): an original's status (Available, Sold), Show Buy original,
   * and once it is on sale its price and taking it off sale. Stricter than a print's price: not a
   * gallerist either. Switching it between Available and Not available is also its artist's
   * (`setOriginalAvailability`, owner 2026-12-14).
   */
  'original.control': ['admin'],
  /**
   * Mark ready to publish, and take it back to draft (owner, 2026-12-04): whoever prepares it in the
   * studio, the artist on their own or their gallerist (as the artist), on records they may edit.
   */
  'exhibition.mark-ready': ['admin', 'gallerist', 'artist'],
  /**
   * A full bake of the draft room, and opening the baked room (owner, 2026-12-04): stored as the
   * draft bake, never what visitors get until the admin publishes. Not while it's marked ready,
   * except for the admin (lib/gallerists/production).
   */
  'exhibition.bake': ['admin', 'gallerist', 'artist'],
  /** Publish / unpublish the page or the 3D room, "Update exhibition" (decision 3). */
  'exhibition.publish': ['admin'],
  /** Create, rotate or read a visitor preview link (decision 3). */
  'exhibition.preview-link': ['admin'],
  /** Send a ready exhibition back to draft, with a note (G2). */
  'exhibition.review': ['admin'],
  /** 3D scan optimization: the optimized model, a raw scan's download (G4). */
  production: ['admin'],
  /** A raw 3D scan for an Object she or they may edit (G4): stored, never placed until optimized. */
  'object.raw-upload': ['admin', 'gallerist', 'artist'],
  /** High-resolution originals: never anyone but the admin, and logged (G5). */
  'original.download': ['admin'],
  /** A one-time link for the artist to upload the image themselves, without logging in (G5). */
  'original.upload-link': ['admin', 'gallerist'],
  'print.order': ['admin'],
  impersonate: ['admin', 'gallerist'],
  'artist.reassign': ['admin'],
  'gallerist.manage': ['admin'],
  /**
   * The cuts panel, a cut change, the statements and Mark paid (docs/gallerist-cut, rule 5). A
   * gallerist reads only their own cuts, on their Sales page.
   */
  'gallerist.cuts': ['admin'],
  'audit.view': ['admin'],
  /** Take over someone's editing lock (G3). Never a gallerist, not even from her own artist. */
  'lock.take-over': ['admin'],
  /** Active now: who is online and what they're editing (G3). */
  'presence.view': ['admin'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role)
}

/**
 * The profile fields a gallerist may change for one of her artists, and an artist for themselves
 * (Q-G13). Email, role, publishing and featuring: the admin only.
 */
export const PROFILE_TEXT_FIELDS = ['name', 'lastName', 'handler', 'biography'] as const

/** Who is acting: the real person, and the account they view as, if any. */
export type ActorLike = {
  id: string
  userType: string
  role: Role
  /** The account they're viewing as (impersonation), or null. */
  as: { id: string } | null
}

/**
 * The terms of originals (docs/unique-sales UQ2; owner, 2026-12-13): their general commission, the
 * Buy original cap, and each artist's gallerist cut on them. The super admin only: another admin reads
 * them. Not in the matrix, whose roles don't tell the two admins apart.
 */
export const canSetOriginalsTerms = (actor: Pick<ActorLike, 'role' | 'userType'>): boolean =>
  actor.role === 'admin' && actor.userType === 'superAdmin'

/** What anyone else is told. */
export const ORIGINALS_TERMS_REFUSED = 'Only the super admin can change this.'

/**
 * Deleting an inquiry for good, when who sent it asks us to (owner, 2026-12-15: a GDPR request). The
 * super admin only; another admin reads and ticks them.
 */
export const canDeleteInquiries = (actor: Pick<ActorLike, 'role' | 'userType'>): boolean =>
  actor.role === 'admin' && actor.userType === 'superAdmin'

/** What anyone else is told. */
export const DELETE_INQUIRY_REFUSED = 'Only the super admin can delete an inquiry.'

/**
 * Approving an original for sale, or sending it back with a note (docs/unique-sales UQ5; owner,
 * 2026-12-13): the super admin only. Another admin reads what is waiting. Never the owner while
 * viewing as a gallerist: the actor is then her.
 */
export const canApproveOriginals = (actor: Pick<ActorLike, 'role' | 'userType'>): boolean =>
  actor.role === 'admin' && actor.userType === 'superAdmin'

/** What anyone else is told. */
export const APPROVE_ORIGINALS_REFUSED = 'Only the super admin can approve it or send it back.'
/** UQ8: the insurer's approval of its packing, the same person's. */
export const PACKING_APPROVAL_REFUSED = 'Only the super admin adds the insurer’s approval.'

/**
 * The sales of originals (docs/unique-sales UQ10–UQ13; AdminUniqueSales: "Only you change statuses"):
 * the super admin starts them, moves them on and pays the artist. Another admin reads them, without
 * where the piece ships from or whether its commission is its own.
 */
export const canManageOriginalSales = (actor: Pick<ActorLike, 'role' | 'userType'>): boolean =>
  actor.role === 'admin' && actor.userType === 'superAdmin'

/** What anyone else is told. */
export const ORIGINAL_SALES_REFUSED = 'Only the super admin can change a sale of an original.'

/** The account a request acts on: the one viewed as, else the person's own. */
export const effectiveIdOf = (actor: ActorLike) => actor.as?.id ?? actor.id

/** What an impersonation target needs to be judged. */
export type ImpersonationTarget = {
  id: string
  userType: string
  galleristStatus: string | null
  managedById: string | null
}

/**
 * Who may view as whom (decision 1, "Impersonation is one-way").
 *  - Admin: anyone but a superAdmin; another admin only by a superAdmin (unchanged).
 *  - Gallerist: only an artist she manages. Never an admin, another gallerist, or an artist
 *    outside her list.
 *  - Artist: nobody.
 * Re-checked on EVERY read of the impersonation cookie, so a reassignment or a deactivation ends
 * it at once.
 */
export function canImpersonate(
  actor: Pick<ActorLike, 'id' | 'userType' | 'role'>,
  target: ImpersonationTarget,
): boolean {
  if (target.id === actor.id) return false
  if (target.userType === 'superAdmin') return false
  if (actor.role === 'admin') {
    return target.userType !== 'admin' || actor.userType === 'superAdmin'
  }
  if (actor.role === 'gallerist') {
    return (
      target.managedById === actor.id &&
      target.userType !== 'admin' &&
      // Never another gallerist, even one whose access ended (G6).
      target.galleristStatus === null
    )
  }
  return false
}

/**
 * A gallerist's whole world (decision 1): herself and the artists she manages. Every gallerist
 * list query filters with this; nothing else may widen it.
 */
export const galleristArtistsWhere = (galleristId: string) => ({
  OR: [{ id: galleristId }, { managedById: galleristId }],
})

/**
 * May this person work on that artist's account? Admin: anyone (the admin pages' rules apply on
 * top). Gallerist: herself and the artists she manages. Artist: only themselves.
 */
export function canWorkOnArtist(
  actor: Pick<ActorLike, 'id' | 'role'>,
  artist: { id: string; managedById: string | null },
): boolean {
  if (actor.role === 'admin') return true
  if (artist.id === actor.id) return true
  return actor.role === 'gallerist' && artist.managedById === actor.id
}

/**
 * The address an artist's originals ship from (docs/unique-sales UQ3, UQ4), to read or to change:
 * that artist, on their own account, and the super admin. Never their gallerist, nor the owner
 * viewing as that gallerist (they see what she sees), nor another admin, viewing as the artist or
 * not. `person` is who is really signed in, `artistId` whose address it is.
 */
export function canSeePickupAddress(
  actor: ActorLike & { person: { id: string; userType: string } },
  artistId: string,
): boolean {
  if (actor.role === 'gallerist' && actor.as !== null) return false
  if (actor.person.userType === 'superAdmin') return true
  return actor.as === null && actor.person.id === artistId
}

/** What anyone else is told. */
export const PICKUP_ADDRESS_REFUSED = 'Only the artist and the super admin can see this address.'

/**
 * The unique-piece terms (docs/unique-sales UQ4): the artist, from their own account, or the super
 * admin for them (owner, 2026-12-14), logged under the super admin's own name. Never a gallerist, nor
 * the owner viewing as one, nor another admin.
 */
export const canAcceptUniqueTerms = (
  actor: ActorLike & { person: { id: string } },
  artistId: string,
): boolean =>
  canSetOriginalsTerms(actor) ||
  (actor.as === null && actor.id === artistId && actor.person.id === artistId)

/** What anyone else is told. */
export const UNIQUE_TERMS_REFUSED =
  'Only the artist, from their own account, or the super admin can accept these terms.'

/**
 * Stripe payouts (connect, disconnect, the Stripe dashboard) are the artist's own banking: only the
 * artist on their own account, or an admin. A gallerist viewing as an artist may look, not act.
 */
export const canManagePayouts = (actor: ActorLike) => actor.role === 'admin' || actor.as === null

/**
 * Print sales under impersonation: not for a gallerist (decision 1, "no sale or buyer"; the
 * impersonation board has no Sales). Her own sales, as herself, stay hers.
 */
export const canSeeSales = (actor: ActorLike) => actor.role !== 'gallerist' || actor.as === null

/** How many days an admin's assignment shows as "New" on Admin › Gallerists › the gallerist. */
export const NEW_ASSIGNMENT_DAYS = 7

/** The browser's session, as far as these rules read it. */
export type SessionLike = {
  user?: { id?: string; userType?: string; galleristStatus?: string | null } | null
  impersonating?: { id: string } | null
} | null

/**
 * The client's twin of `seesOwnerView` (lib/gallerists/actor), for the editors' "is this yours?"
 * redirects: the owner, whoever views as them, or an admin. UI only: the API decides.
 */
export function sessionSeesOwnerView(session: SessionLike | undefined, ownerId: string): boolean {
  if (!session?.user?.id) return false
  if (roleOf(session.user) === 'admin') return true
  return (session.impersonating?.id ?? session.user.id) === ownerId
}

/** The real person's role, from the browser's session (UI only: the API decides). */
export const sessionRole = (session: SessionLike | undefined): Role | null =>
  session?.user?.id ? roleOf(session.user) : null

/** Where someone lands after signing in: the admin's dashboard, a gallerist's home, the studio. */
export function homePathFor(user: RoleSource | null | undefined): string {
  if (!user) return '/dashboard'
  const role = roleOf(user)
  if (role === 'admin') return '/admin/dashboard'
  if (role === 'gallerist') return '/gallerist'
  return '/dashboard'
}
