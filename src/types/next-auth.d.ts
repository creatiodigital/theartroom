import 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email?: string | null
      name?: string | null
      handler?: string
      userType?: string
      /** docs/gallerists: 'invited' | 'active' | 'deactivated', or null for anyone else. */
      galleristStatus?: string | null
      mustChangePassword?: boolean
    }
    impersonating?: {
      id: string
      name: string
      handler: string
    }
    /**
     * docs/gallerists: set only while an admin views as a gallerist. `user` is then THAT GALLERIST,
     * so every check in the app treats the admin exactly as her; this is the admin, for what must
     * name the real person (the audit log, edit locks, Active now, a message's sender) and for the
     * admin pages, which are always the admin's own.
     */
    admin?: {
      id: string
      name: string
      email: string | null
      userType: string
      /** The gallerist's full name. */
      galleristName: string
    }
  }

  interface User {
    handler?: string
    userType?: string
    galleristStatus?: string | null
    mustChangePassword?: boolean
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
    handler?: string
    userType?: string
    galleristStatus?: string | null
    mustChangePassword?: boolean
  }
}
