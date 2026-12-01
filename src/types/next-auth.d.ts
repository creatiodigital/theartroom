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
