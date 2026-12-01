import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { auth } from '@/auth'
import {
  actorFromSession,
  getActor,
  seesOwnerView,
  withoutOriginalLocation,
} from '@/lib/gallerists/actor'
import { recordAudit } from '@/lib/gallerists/audit'
import { getEffectiveUserId } from '@/lib/authUtils'
import { isArtworkKind } from '@/lib/artwork/artworkKinds'
import {
  countObjectMedia,
  objectWriteData,
  parseObjectFields,
  type ObjectMediaCounts,
} from '@/lib/artwork/objectArtwork'
import { PUBLIC_ARTWORK_OMIT } from '@/lib/artworkFields'
import prisma from '@/lib/prisma'
import { generateUniqueSlug } from '@/lib/slugify'
import { sanitizeLine } from '@/utils/sanitizeLine'

export const dynamic = 'force-dynamic'

// GET artworks for a user — the dashboard list and the wall editor's media
// library. Public reads are allowed (published artists only) but get no print
// pricing internals.
export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    const { searchParams } = new URL(request.url)
    const userId = searchParams.get('userId')
    const artworkType = searchParams.get('artworkType')
    const featured = searchParams.get('featured')

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 })
    }

    // Permission rules:
    // - SuperAdmin: can see own + other admins + all artists/curators
    // - Admin: can see own + all artists/curators (NOT other admins or superAdmin)
    // - Artist/Curator: can see only own
    const requesterType = session?.user?.userType
    const requesterId = session?.user?.id
    const isSuperAdmin = requesterType === 'superAdmin'
    const isAdmin = requesterType === 'admin'

    // Fetch target user's type to check permissions
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { userType: true, published: true },
    })

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const targetType = targetUser.userType
    const targetIsAdminOrAbove = targetType === 'admin' || targetType === 'superAdmin'

    // Mirrors the access rules resolved below: the target's own account, or an
    // admin acting on an artist, may see draft exhibition titles.
    // Since docs/gallerists: also whoever views as the target (lib/gallerists/actor).
    const viewerOwnsTarget = seesOwnerView(actorFromSession(session), userId)

    // An unpublished artist is hidden everywhere public — their works too.
    // Answered exactly like a missing user.
    if (!viewerOwnsTarget && !targetUser.published) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Check access permissions
    if (session?.user) {
      // SuperAdmin can see everything
      if (isSuperAdmin) {
        // Allow access
      }
      // Admin can see their own + artists/curators (but NOT other admins or superAdmin)
      else if (isAdmin) {
        if (targetIsAdminOrAbove && userId !== requesterId) {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 })
        }
      }
      // Artists/Curators can only see their own
      else {
        if (userId !== requesterId) {
          // Allow public access to artist/curator profiles (non-admin accounts)
          if (targetIsAdminOrAbove) {
            return NextResponse.json({ error: 'Access denied' }, { status: 403 })
          }
        }
      }
    } else {
      // Public (unauthenticated) users can only see artist/curator artworks
      if (targetIsAdminOrAbove) {
        return NextResponse.json({ error: 'Access denied' }, { status: 403 })
      }
    }

    const artworks = await prisma.artwork.findMany({
      where: {
        userId,
        ...(artworkType && { artworkType }),
        ...(featured === 'true' && { featured: true }),
      },
      orderBy: { order: 'asc' },
      // Never expose the full-res master URL/metadata on a public read.
      omit: PUBLIC_ARTWORK_OMIT,
      include: {
        exhibitionArtworks: {
          // This endpoint serves unauthenticated callers, and the include
          // carried every exhibition title an artwork belonged to — drafts
          // included. Membership is now a checkbox rather than a consequence
          // of hanging a work, so curating into a draft show would have put
          // that draft's name in a public response.
          //
          // The owner and admins still see their own drafts; everyone else
          // sees published shows only.
          where: viewerOwnsTarget ? {} : { exhibition: { published: true } },
          select: {
            id: true,
            exhibitionId: true,
            exhibition: { select: { id: true, mainTitle: true } },
          },
        },
        // Live variants only — `published && blocked` is what buyers can
        // actually reserve against (an unblocked variant is paused from sale).
        limitedVariants: {
          where: { published: true, blocked: true, priceCents: { not: null } },
          select: { id: true },
        },
      },
    })

    // Objects (docs/objects): their photos, videos and reels, counted for the library row. One
    // query, and only when there are Objects.
    const objectIds = artworks.filter((a) => a.artworkType === 'object').map((a) => a.id)
    const objectMedia = new Map<string, ObjectMediaCounts>()
    if (objectIds.length > 0) {
      const media = await prisma.artworkMedia.findMany({
        where: { artworkId: { in: objectIds } },
        select: { artworkId: true, kind: true, role: true, width: true, height: true },
      })
      for (const id of objectIds) {
        objectMedia.set(id, countObjectMedia(media.filter((m) => m.artworkId === id)))
      }
    }

    // `sellingNow` — is this artwork buyable as a print RIGHT NOW? Same rule
    // the checkout enforces (`validateAndPriceItem`): print sales on, and
    // either a live priced variant (limited) or an artwork-level price (open).
    // Only images print, so nothing else can qualify.
    //
    // The artist's cut and the print setup stay with the owner and admins:
    // `printPriceCents` is the gallery's margin one subtraction away.
    const withSellingState = artworks.map((a) => {
      const { limitedVariants, ...rest } = a
      const sellingNow =
        a.artworkType === 'image' &&
        a.printEnabled === true &&
        (a.editionType === 'limited' ? limitedVariants.length > 0 : Boolean(a.printPriceCents))
      const objectCounts = objectMedia.get(a.id)
      const extra = objectCounts ? { sellingNow, objectMedia: objectCounts } : { sellingNow }
      if (viewerOwnsTarget) return { ...rest, ...extra }
      const {
        printPriceCents: _printPriceCents,
        printOptions: _printOptions,
        printPresentation: _printPresentation,
        printRecommendations: _printRecommendations,
        ...publicFields
      } = rest
      return { ...publicFields, ...extra }
    })

    return NextResponse.json(withSellingState)
  } catch (error) {
    console.error('[GET /api/artworks] error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

// POST create new artwork (requires auth)
export async function POST(request: NextRequest) {
  try {
    // Require authentication and get effective user ID
    const { userId, error: authError } = await getEffectiveUserId()
    if (authError) return authError

    const body = await request.json()
    const { artworkType, title, author, year, technique, dimensions, description, featured } = body

    if (artworkType !== undefined && artworkType !== null && !isArtworkKind(artworkType)) {
      return NextResponse.json({ error: 'Unknown artwork type.' }, { status: 400 })
    }
    // Objects (docs/objects): their own fields, and never print sales.
    const objectFields = artworkType === 'object' ? parseObjectFields(body) : null
    if (objectFields && !objectFields.ok) {
      return NextResponse.json({ error: objectFields.error }, { status: 400 })
    }
    const objectData = objectFields?.ok ? objectWriteData(objectFields.data, null) : {}

    // Sanitize single-line text fields. Description is rich-text HTML
    // (TipTap) — not sanitized here, DOMPurify cleans at render time.
    const cleanTitle = typeof title === 'string' ? sanitizeLine(title) : ''
    const cleanAuthor = typeof author === 'string' ? sanitizeLine(author) : ''
    const cleanYear = typeof year === 'string' ? sanitizeLine(year) : ''
    const cleanTechnique = typeof technique === 'string' ? sanitizeLine(technique) : ''
    const cleanDimensions = typeof dimensions === 'string' ? sanitizeLine(dimensions) : ''

    // Length caps post-sanitize. Generous to allow real-world data
    // (multi-language titles, complex techniques, etc.) but bounded.
    if (
      cleanTitle.length > 200 ||
      cleanAuthor.length > 150 ||
      cleanYear.length > 30 ||
      cleanTechnique.length > 200 ||
      cleanDimensions.length > 100
    ) {
      return NextResponse.json({ error: 'One or more fields are too long.' }, { status: 400 })
    }

    // Auto-generate title if not provided
    let finalTitle = cleanTitle
    if (!finalTitle) {
      // Count existing artworks to generate "Untitled 1", "Untitled 2", etc.
      const count = await prisma.artwork.count({
        where: { userId },
      })
      finalTitle = `Untitled ${count + 1}`
    }

    const slug = await generateUniqueSlug(finalTitle)

    const artwork = await prisma.artwork.create({
      data: {
        userId,
        name: finalTitle, // Use title as name for backwards compatibility
        slug,
        artworkType: artworkType || 'image',
        title: finalTitle,
        author: cleanAuthor || null,
        year: cleanYear || null,
        technique: cleanTechnique || null,
        dimensions: cleanDimensions || null,
        description: description || null,
        featured: featured === true || featured === 'true',
        ...objectData,
      },
    })

    const actor = await getActor()
    await recordAudit(actor, {
      action: 'artwork.create',
      record: { type: 'artwork', id: artwork.id, label: artwork.title },
    })
    return NextResponse.json(withoutOriginalLocation(actor, artwork), { status: 201 })
  } catch (error) {
    console.error('[POST /api/artworks] error:', error)
    return NextResponse.json({ error: 'Failed to create artwork' }, { status: 500 })
  }
}
