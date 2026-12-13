import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'
import bcrypt from 'bcryptjs'

import { isSuperAdmin } from '@/lib/authUtils'
import { cutResetRows } from '@/lib/galleristCut/cutHistory'
import { requirePermission } from '@/lib/gallerists/actor'
import { setManagedBy } from '@/lib/gallerists/management'
import { can } from '@/lib/gallerists/permissions'
import { recordAudit } from '@/lib/gallerists/audit'
import prisma from '@/lib/prisma'
import { generateProvisionalPassword, validatePassword } from '@/utils/password'

// POST create new artist — admins (AddArtistModal in the admin dashboard) and, since
// docs/gallerists G1, gallerists (their Add artist). userType is an allowlist; creating an
// 'admin' requires superAdmin (mirrors the modal, which only offers it to superAdmins), and
// 'superAdmin' can never be minted through this route. A gallerist only ever creates an artist,
// managed by her, with no password she sees: the artist signs in once the admin invites them.
export async function POST(request: NextRequest) {
  try {
    const { actor, session, error } = await requirePermission('artist.create')
    if (error) return error
    const byGallerist = actor.role === 'gallerist'

    const body = await request.json()
    const { name, lastName, handler, email, biography } = body
    const password = byGallerist ? undefined : body.password
    const userType = byGallerist ? 'artist' : body.userType

    // Validate required fields
    if (!name || !lastName || !handler || !email) {
      return NextResponse.json(
        { error: 'Name, lastName, handler, and email are required' },
        { status: 400 },
      )
    }

    const allowedTypes = isSuperAdmin(session.user.userType)
      ? ['artist', 'curator', 'admin']
      : ['artist', 'curator']
    if (userType && !allowedTypes.includes(userType)) {
      return NextResponse.json(
        { error: `userType must be one of: ${allowedTypes.join(', ')}` },
        {
          status: 403,
        },
      )
    }

    // Determine password: use provided or auto-generate provisional
    let rawPassword = password as string | undefined
    let isProvisional = false

    if (!rawPassword) {
      rawPassword = generateProvisionalPassword()
      isProvisional = true
    } else {
      // Validate manual password
      const validation = validatePassword(rawPassword)
      if (!validation.valid) {
        return NextResponse.json(
          { error: `Password must have ${validation.errors.join(', ')}` },
          { status: 400 },
        )
      }
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 10)

    const artist = await prisma.user.create({
      data: {
        name,
        lastName,
        handler,
        email,
        biography: biography || '',
        password: hashedPassword,
        mustChangePassword: isProvisional,
        userType: userType || 'artist',
        // A gallerist's artist is hers from the start (decision 1); never "New" on her admin page.
        ...(byGallerist && {
          managedById: actor.id,
          managedSince: new Date(),
          managedAssignedById: actor.id,
        }),
      },
      // Never return the full row — it carries the password hash and the
      // login/reset secret columns.
      select: {
        id: true,
        name: true,
        lastName: true,
        handler: true,
        email: true,
        biography: true,
        userType: true,
      },
    })

    // docs/gallerist-cut: an artist the gallerist adds is theirs from now on, with no cut set.
    if (byGallerist) {
      const gallerist = await prisma.user.findUnique({
        where: { id: actor.id },
        select: { id: true, name: true, lastName: true },
      })
      const now = new Date()
      await prisma.galleristCutChange.createMany({
        data: cutResetRows(
          [{ id: artist.id, galleristCutPct: null, galleristOriginalsCutPct: null }],
          gallerist,
          actor.person,
          now,
        ),
      })
    }

    await recordAudit(actor, {
      action: 'artist.create',
      record: { type: 'artist', id: artist.id, label: `${artist.name} ${artist.lastName}`.trim() },
      details: byGallerist ? { managedBy: 'creator' } : undefined,
    })

    // docs/gallerists G6: the admin's Add user › Managed by (an artist only; default The Art Room).
    // The same move as Assign artists…, so it's logged and shows to her as "New".
    let managedByError: string | null = null
    if (
      !byGallerist &&
      artist.userType === 'artist' &&
      typeof body.managedById === 'string' &&
      body.managedById &&
      can(actor.role, 'artist.reassign')
    ) {
      const assigned = await setManagedBy({
        actor,
        artistIds: [artist.id],
        galleristId: body.managedById,
      })
      if (!assigned.ok) managedByError = assigned.error
    }

    // Refresh the homepage's featured-artists strip.
    revalidatePath('/')

    return NextResponse.json(
      {
        ...artist,
        // The temporary password is the admin's to hand over (the invite), never the gallerist's.
        provisionalPassword: isProvisional && !byGallerist ? rawPassword : undefined,
        // Created, but not given to that gallerist (the dialog says so).
        managedByError,
      },
      { status: 201 },
    )
  } catch (error: unknown) {
    console.error('[POST /api/artists] error:', error)

    // Handle unique constraint errors
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'Handler or email already exists' }, { status: 409 })
    }

    return NextResponse.json({ error: 'Failed to create artist' }, { status: 500 })
  }
}
