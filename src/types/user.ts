export type TUser = {
  id: string
  name: string
  lastName: string
  handler: string
  biography: string
  userType: string
  email: string
  profileImageUrl?: string
  isFeatured?: boolean
  published?: boolean
  /** docs/gallerists G6 (admin Users list): the gallerist role, and who manages this artist. */
  galleristStatus?: 'invited' | 'active' | 'deactivated' | null
  managedBy?: { id: string; name: string; lastName: string } | null
}
