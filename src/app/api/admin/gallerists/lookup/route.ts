import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requirePermission } from '@/lib/gallerists/actor'
import { normalizeEmail } from '@/lib/gallerists/management'
import prisma from '@/lib/prisma'

/**
 * Invite gallerist's "found by email" (docs/gallerists G6, decision 6): the account that already
 * has this email, if any, so the dialog can offer to link it.
 */
export async function GET(request: NextRequest) {
  const { error } = await requirePermission('gallerist.manage')
  if (error) return error
  const email = normalizeEmail(request.nextUrl.searchParams.get('email'))
  if (!email) return NextResponse.json({ account: null })
  const account = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      lastName: true,
      email: true,
      userType: true,
      galleristStatus: true,
    },
  })
  return NextResponse.json({ account })
}
