import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { deleteFromR2, deletePrivateR2Key } from '@/lib/r2'
import { deleteArtworkPresentationFolder } from '@/lib/printPresentation/storage'

import { requireOwnership } from '@/lib/authUtils'
import { isArtworkKind } from '@/lib/artwork/artworkKinds'
import { ON_SALE_MESSAGES, isOnSale, isSizeOnSale } from '@/lib/artwork/onSale'
import { recordPriceChanges, type PriceChange } from '@/lib/artwork/priceAudit'
import { OBJECT_PRINT_OFF, objectWriteData, parseObjectFields } from '@/lib/artwork/objectArtwork'
import { EDITOR_ONLY_FIELDS, PUBLIC_ARTWORK_OMIT } from '@/lib/artworkFields'
import { floorArtworkIds, parseFloorLayout, withoutArtwork } from '@/lib/floor/floorLayout'
import { saveLimitedVariants } from '@/lib/editions/saveLimitedVariants'
import { parseIncomingVariants } from '@/lib/editions/parseIncomingVariants'
import {
  MAX_LONG_EDGE_CM,
  TPS_FRAME_TYPES,
  TPS_PAPERS,
  TPS_WINDOW_MOUNTS,
  withFixedLongCm,
} from '@/lib/print-providers/printspace'
import type { PrintRecommendations, PrintRestrictions } from '@/lib/print-providers'
import { Prisma } from '@/generated/prisma'
import { auth } from '@/auth'
import {
  actorFromSession,
  forbidden,
  getActor,
  lockedExhibitionError,
  seesOwnerView,
  withoutOriginalLocation,
} from '@/lib/gallerists/actor'
import { EDIT_COALESCE_MINUTES, changedFields, recordAudit } from '@/lib/gallerists/audit'
import {
  editLockError,
  isRecordNotFound,
  staleError,
  takeEditVersion,
} from '@/lib/gallerists/editLocks'
import { can } from '@/lib/gallerists/permissions'
import prisma from '@/lib/prisma'
import { secondLanguageOf, secondTextFields } from '@/lib/roomLanguage'
import { recordSlugChange } from '@/lib/seo/slugRedirects'
import { generateUniqueSlug } from '@/lib/slugify'
import { isOriginalOnSale } from '@/lib/uniqueSales/piece'
import { parseUniquePiece, readStoredPiece, readUniquePiece } from '@/lib/uniqueSales/pieceStore'
import { sanitizeLine } from '@/utils/sanitizeLine'

// Defense-in-depth: only persist printOptions whose shape matches what
// the wizard understands. Any unknown keys or unknown ids get dropped.
// Empty/all-covering dimensions are stripped — null stands for "no
// restrictions" throughout the stack.
//
// Canonical PrintRestrictions shape: `{ allowed: { dimId: ids[] } }`, plus `fixedLongCm` when an open
// edition is sold in one size (AR-198; the size itself is worked out when read, getFixedPrintSize).
function cleanIds(arr: unknown, universe: readonly { id: string }[]): string[] | undefined {
  if (!Array.isArray(arr)) return undefined
  const universeIds = new Set(universe.map((u) => u.id))
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of arr) {
    if (typeof item !== 'string') continue
    if (!universeIds.has(item)) continue
    if (seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  // Whole-universe-or-empty ≡ no restriction → drop.
  if (out.length === 0 || out.length === universe.length) return undefined
  return out
}

function sanitizePrintOptions(raw: unknown): PrintRestrictions | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const inner =
    obj.allowed && typeof obj.allowed === 'object' ? (obj.allowed as Record<string, unknown>) : {}
  const next: Record<string, string[]> = {}
  const paperIds = cleanIds(inner.paper, TPS_PAPERS)
  const frameTypeIds = cleanIds(inner.frameType, TPS_FRAME_TYPES)
  const windowMountIds = cleanIds(inner.windowMount, TPS_WINDOW_MOUNTS)
  if (paperIds) next.paper = paperIds
  if (frameTypeIds) next.frameType = frameTypeIds
  if (windowMountIds) next.windowMount = windowMountIds
  const fixedLongCm =
    typeof obj.fixedLongCm === 'number' &&
    obj.fixedLongCm > 0 &&
    obj.fixedLongCm <= MAX_LONG_EDGE_CM
      ? obj.fixedLongCm
      : null
  return withFixedLongCm(Object.keys(next).length === 0 ? null : { allowed: next }, fixedLongCm)
}

// Sanitize artist-set recommendations. Today only paper IDs are
// accepted. Any paper that's been hard-restricted in `printOptions`
// is dropped here — a paper can't be both vetoed and recommended.
function sanitizePrintRecommendations(
  raw: unknown,
  restrictions: PrintRestrictions | null,
): PrintRecommendations | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const paperIdsRaw = obj.paper
  if (!Array.isArray(paperIdsRaw)) return null
  const universeIds = new Set<string>(TPS_PAPERS.map((p) => p.id))
  const allowedPapers = restrictions?.allowed?.paper
  const allowedSet = allowedPapers ? new Set(allowedPapers) : null
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of paperIdsRaw) {
    if (typeof item !== 'string') continue
    if (!universeIds.has(item)) continue
    if (allowedSet && !allowedSet.has(item)) continue
    if (seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out.length === 0 ? null : { paper: out }
}

// GET single artwork
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      // Never expose the full-res master URL / metadata on this public read.
      omit: PUBLIC_ARTWORK_OMIT,
      include: {
        limitedVariants: {
          orderBy: { order: 'asc' },
        },
        // Just the two name halves, so the editor can prefill the Author field
        // with the artwork's OWN artist rather than whoever is signed in. Adds
        // nothing private to this public read — an artist's first and last name
        // is already on their public portfolio page.
        user: { select: { name: true, lastName: true, published: true } },
      },
    })

    if (!artwork) {
      return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    }

    // This route has no session gate — the editors reach it constantly and it
    // predates the edition ledger. What it acquired since is private: the
    // artist's cut, unannounced draft variants, and live sales counts. So fork
    // on privilege rather than bolting on `requireOwnership`, which would break
    // the dashboard and wall-view loaders that legitimately depend on it.
    // The owner, whoever views as them, or an admin (lib/gallerists/actor).
    const viewer = actorFromSession(await auth())

    if (!viewer || !seesOwnerView(viewer, artwork.userId)) {
      // An unpublished artist's works are hidden from the public.
      if (!artwork.user.published) {
        return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
      }
      // `printPriceCents` is the artist's cut. Public callers get the artwork
      // and its ON-SALE variants only, stripped of pricing and admin state.
      const { printPriceCents: _artistCut, ...publicArtwork } = artwork
      return NextResponse.json({
        ...publicArtwork,
        limitedVariants: artwork.limitedVariants
          .filter((v) => v.published && v.blocked && v.priceCents !== null)
          .map(
            ({
              published: _published,
              blocked: _blocked,
              order: _order,
              priceCents: _priceCents,
              ...variant
            }) => variant,
          ),
      })
    }

    // Everything below is privileged-only, including the two aggregations —
    // an anonymous caller must not be able to make us compute them at all.

    // How many copies of each variant are already committed (reserved or sold).
    // The dashboard needs this to tell the truth about what can be deleted: a
    // variant an admin has unblocked shows no "Currently Selling" badge, yet
    // still can't be removed if a real order owns one of its numbers. Without
    // it the editor offers a Delete button the server can only refuse.
    const variantIds = artwork.limitedVariants.map((v) => v.id)
    const committedByVariant = new Map<string, number>()
    const soldByVariant = new Map<string, number>()
    if (variantIds.length > 0) {
      const grouped = await prisma.editionNumber.groupBy({
        by: ['variantId'],
        where: { variantId: { in: variantIds }, state: { in: ['reserved', 'sold'] } },
        _count: { _all: true },
      })
      for (const g of grouped) committedByVariant.set(g.variantId, g._count._all)

      // How many copies a BUYER actually took, which is a narrower question
      // than the one above and the only one the badge should answer.
      //
      // A number goes `reserved` the moment a PaymentIntent is created — the
      // oversell guard, so two people checking out the last copy can't both be
      // charged for it. Someone who opens checkout and wanders off therefore
      // leaves a reserved number behind for up to a day, until the reconcile
      // cron sweeps it. Counting those as sales told the owner "5 sold" on a
      // variant nobody had paid a cent for.
      //
      // `orderItemId` is the line that separates the two: it is set at
      // AUTHORIZATION (bindEditionNumbersToOrderItem), when a real order takes
      // ownership. `state: 'sold'` only arrives later, at capture — so sold
      // alone would hide an authorized order still waiting to be placed, which
      // is wrong in the opposite direction. Either condition means a buyer
      // committed; neither means someone was just playing with the wizard.
      const soldGrouped = await prisma.editionNumber.groupBy({
        by: ['variantId'],
        where: {
          variantId: { in: variantIds },
          OR: [{ state: 'sold' }, { orderItemId: { not: null } }],
        },
        _count: { _all: true },
      })
      for (const g of soldGrouped) soldByVariant.set(g.variantId, g._count._all)
    }

    // Exhibitions currently showing this artwork on their page. Membership is
    // `showOnPage`, not row existence — a row hung in a room but unchecked from
    // the page is deliberately excluded, so the dashboard's Exhibitions picker
    // only pre-checks shows the artwork is actually curated into. Without this,
    // the picker would always render blank and the next unrelated save would
    // silently strip the artwork from every exhibition it is really in.
    const memberOf = await prisma.exhibitionArtwork.findMany({
      where: { artworkId: id, showOnPage: true },
      select: { exhibitionId: true, sectionId: true },
    })

    // AR-182: the exhibitions whose 3D room hangs this text, each with its second language (null:
    // none yet), for the text page's Second language line (where the version shows, or why not).
    const textRooms =
      artwork.artworkType === 'text'
        ? [
            ...new Map(
              (
                await prisma.exhibitionArtwork.findMany({
                  where: { artworkId: id, wallId: { not: null } },
                  select: {
                    exhibition: { select: { id: true, mainTitle: true, secondLanguage: true } },
                  },
                })
              ).map(({ exhibition }) => [
                exhibition.id,
                {
                  id: exhibition.id,
                  title: exhibition.mainTitle,
                  language: secondLanguageOf(exhibition.secondLanguage)?.code ?? null,
                },
              ]),
            ).values(),
          ]
        : []

    // The scan's and the master's details (G4, G5), left out of the public read above: the
    // editor's own. The master's size, format and DPI too, for Original received and the print
    // sizes (never its address: that stays the admin's download).
    const details = await prisma.artwork.findUnique({
      where: { id },
      select: {
        ...EDITOR_ONLY_FIELDS,
        originalSizeBytes: true,
        originalFormat: true,
        originalDpi: true,
        originalKey: true,
        originalImageUrl: true,
      },
    })
    const { originalKey, originalImageUrl, ...editorDetails } = details ?? {}

    return NextResponse.json({
      ...artwork,
      ...editorDetails,
      // Whether there is a file to print from: a row can know the pixels and have none.
      hasOriginal: Boolean(originalKey || originalImageUrl),
      // "Sell as unique piece" (docs/unique-sales UQ4), each part only for who may see it.
      uniquePiece: await readUniquePiece(viewer, artwork),
      textRooms,
      exhibitionIds: memberOf.map((m) => m.exhibitionId),
      // The section each show places this work in (null = no section), so the
      // Exhibitions picker pre-selects instead of resetting on every save.
      exhibitionSections: Object.fromEntries(memberOf.map((m) => [m.exhibitionId, m.sectionId])),
      limitedVariants: artwork.limitedVariants.map((v) => ({
        ...v,
        committedCount: committedByVariant.get(v.id) ?? 0,
        soldCount: soldByVariant.get(v.id) ?? 0,
      })),
    })
  } catch (error) {
    console.error('[GET /api/artworks/[id]] error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

// PUT update artwork (requires auth + ownership)
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    // Verify ownership
    const existing = await prisma.artwork.findUnique({
      where: { id },
      select: {
        userId: true,
        title: true,
        slug: true,
        editionType: true,
        editionLocked: true,
        printPriceCents: true,
        originalWidth: true,
        originalHeight: true,
        artworkType: true,
        heightCm: true,
        widthCm: true,
        depthCm: true,
        editVersion: true,
      },
    })
    if (!existing) return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    const { error: authError } = await requireOwnership(existing.userId)
    if (authError) return authError
    // docs/price-lock: the real person's role decides, never the account viewed as.
    const actor = await getActor()
    const role = actor?.role ?? 'artist'

    const body = await request.json()
    // docs/gallerists G3: not while someone else edits it, and not over a save made since the
    // editor loaded it (the version it sends; the version is never a field).
    const expectedVersion = takeEditVersion(body)
    const editing = await editLockError(actor, 'artwork', id)
    if (editing) return editing
    if (expectedVersion !== null && expectedVersion !== existing.editVersion) return staleError()

    // The type is chosen when the artwork is created. An Object never becomes another type and
    // nothing becomes an Object: an image's print sales (prices, a locked edition) must not ride
    // along into a type that never sells prints (docs/objects).
    if (body.artworkType !== undefined && !isArtworkKind(body.artworkType)) {
      return NextResponse.json({ error: 'Unknown artwork type.' }, { status: 400 })
    }
    const nextType = body.artworkType ?? existing.artworkType
    const isObject = nextType === 'object'
    if (isObject !== (existing.artworkType === 'object')) {
      return NextResponse.json(
        { error: 'An artwork cannot be turned into an Object, or an Object into another type.' },
        { status: 400 },
      )
    }

    // Objects: their own fields (only those sent), and never print sales.
    const objectFields = isObject ? parseObjectFields(body) : null
    if (objectFields && !objectFields.ok) {
      return NextResponse.json({ error: objectFields.error }, { status: 400 })
    }
    const objectData = objectFields?.ok ? objectWriteData(objectFields.data, existing) : {}

    // docs/unique-sales UQ4: the "Sell as unique piece" section, from the studio's editor only (the
    // 3D editor's window doesn't send it). An image sold as one has real sizes and a weight too.
    const unique =
      body.unique === undefined || !actor
        ? null
        : parseUniquePiece(
            actor,
            body.unique,
            { userId: existing.userId, artworkType: nextType },
            await readStoredPiece(id),
          )
    if (unique && !unique.ok) {
      return NextResponse.json({ error: unique.error }, { status: unique.status })
    }
    const pieceSizes = unique && !isObject ? parseObjectFields(body) : null
    if (pieceSizes && !pieceSizes.ok) {
      return NextResponse.json({ error: pieceSizes.error }, { status: 400 })
    }

    // Sanitize single-line text fields. `description` and `textContent`
    // are rich-text HTML — left untouched here, DOMPurify cleans at
    // render time. Length caps reject oversized payloads (defense
    // against control-char padding).
    if (body.title !== undefined) body.title = sanitizeLine(String(body.title))
    if (body.author !== undefined) body.author = sanitizeLine(String(body.author))
    if (body.year !== undefined) body.year = sanitizeLine(String(body.year))
    if (body.technique !== undefined) body.technique = sanitizeLine(String(body.technique))
    if (body.dimensions !== undefined) body.dimensions = sanitizeLine(String(body.dimensions))

    if (
      (typeof body.title === 'string' && body.title.length > 200) ||
      (typeof body.author === 'string' && body.author.length > 150) ||
      (typeof body.year === 'string' && body.year.length > 30) ||
      (typeof body.technique === 'string' && body.technique.length > 200) ||
      (typeof body.dimensions === 'string' && body.dimensions.length > 100)
    ) {
      return NextResponse.json({ error: 'One or more fields are too long.' }, { status: 400 })
    }

    // Regenerate slug if title changed
    const titleChanged = body.title && body.title !== existing.title
    const slug = titleChanged ? await generateUniqueSlug(body.title) : undefined

    // Normalize print-sales inputs. `printPriceCents` is an integer in
    // minor units (cents); null means "price not set". `printEnabled`
    // without a price still persists — the checkout gate checks for both.
    const rawPrice = body.printPriceCents
    const parsedPrice =
      rawPrice === null || rawPrice === undefined || rawPrice === '' ? null : Number(rawPrice)
    // A price, when given, must be a positive amount. A €0 cut showed the work
    // as buyable in the catalog while checkout refused it.
    if (parsedPrice !== null && !(Number.isFinite(parsedPrice) && Math.round(parsedPrice) >= 1)) {
      return NextResponse.json(
        { error: 'The print price must be greater than 0.' },
        { status: 400 },
      )
    }
    const printPriceCents = parsedPrice === null ? null : Math.round(parsedPrice)

    // Limited-edition fields. `printEditionTotal` is an integer count
    // of prints in the series; meaningful only when the flag is on.
    const printEditionLimited =
      body.printEditionLimited === true || body.printEditionLimited === 'true'
    const rawEditionTotal = body.printEditionTotal
    const parsedEditionTotal =
      rawEditionTotal === null || rawEditionTotal === undefined || rawEditionTotal === ''
        ? null
        : Number(rawEditionTotal)
    const printEditionTotal =
      parsedEditionTotal !== null && Number.isFinite(parsedEditionTotal) && parsedEditionTotal > 0
        ? Math.round(parsedEditionTotal)
        : null

    // Edition type — the canonical open/limited switch. One-way door:
    // once an artwork is locked (a variant has been published) it can
    // never revert to 'open'. Defaults to the stored value when the body
    // doesn't carry it.
    const requestedEditionType =
      body.editionType === 'limited' || body.editionType === 'open'
        ? body.editionType
        : existing.editionType
    // docs/price-lock P1: once the work is on sale, open vs limited is final for the artist. An
    // open edition: the admin or a gallerist may switch it (`price.change`); a limited one, whose
    // sizes are numbered editions, only the admin (`limited.change`).
    if (isOnSale(existing) && requestedEditionType !== existing.editionType) {
      const allowed =
        existing.editionType === 'limited' ? can(role, 'limited.change') : can(role, 'price.change')
      if (!allowed) {
        return NextResponse.json(
          {
            error:
              existing.editionType === 'limited'
                ? ON_SALE_MESSAGES.limitedWork
                : ON_SALE_MESSAGES.editionType,
          },
          { status: 409 },
        )
      }
    }
    const editionType = isObject ? OBJECT_PRINT_OFF.editionType : requestedEditionType

    // docs/price-lock P1: an open edition on sale keeps its price per print, but for the admin or
    // a gallerist. Every save sends the price, so only a different amount is a change.
    if (
      isOnSale(existing) &&
      existing.editionType === 'open' &&
      printPriceCents !== existing.printPriceCents &&
      !can(role, 'price.change')
    ) {
      return NextResponse.json({ error: ON_SALE_MESSAGES.price }, { status: 409 })
    }

    // docs/price-lock P1: a limited size on sale keeps its price, but for the admin. Judged here,
    // before anything is written (saveLimitedVariants judges it again).
    const incomingVariants =
      editionType === 'limited' && Array.isArray(body.limitedVariants)
        ? parseIncomingVariants(body.limitedVariants)
        : null
    const livePriceChange = can(role, 'limited.change')
    if (incomingVariants && !livePriceChange) {
      const live = (
        await prisma.limitedVariant.findMany({
          where: { artworkId: id, published: true },
          select: { id: true, published: true, blocked: true, priceCents: true },
        })
      ).filter(isSizeOnSale)
      const priceOf = new Map(live.map((v) => [v.id, v.priceCents]))
      if (
        incomingVariants.some(
          (v) => v.id !== undefined && priceOf.has(v.id) && priceOf.get(v.id) !== v.priceCents,
        )
      ) {
        return NextResponse.json({ error: ON_SALE_MESSAGES.limitedSize }, { status: 409 })
      }
    }

    // Sanitize artist-set printing restrictions.
    const printOptions = sanitizePrintOptions(body.printOptions)
    // Sanitize recommendations — depends on restrictions to enforce the
    // "can't recommend a vetoed paper" invariant.
    const printRecommendations = sanitizePrintRecommendations(
      body.printRecommendations,
      printOptions,
    )

    // Base update data (fields that definitely exist)
    // Sync name with title so all consumers see the updated label
    const baseData = {
      name: body.title || body.name,
      artworkType: body.artworkType,
      title: body.title,
      ...(slug && { slug }),
      author: body.author,
      year: body.year,
      technique: body.technique,
      dimensions: body.dimensions,
      description: body.description,
      textContent: body.textContent,
      // AR-182: the second-language version (only when sent; empty = same in both languages).
      ...secondTextFields(body.textContentSecond),
      featured: body.featured === true || body.featured === 'true',
      printEnabled: body.printEnabled === true || body.printEnabled === 'true',
      printPriceCents,
      editionType,
      printEditionLimited,
      printEditionTotal,
      // Prisma's nullable-Json update slot doesn't accept a bare `null`
      // — the DB NULL value is signaled via Prisma.DbNull sentinel.
      printOptions:
        printOptions === null ? Prisma.DbNull : (printOptions as unknown as Prisma.InputJsonValue),
      printRecommendations:
        printRecommendations === null
          ? Prisma.DbNull
          : (printRecommendations as unknown as Prisma.InputJsonValue),
      ...objectData,
      ...(pieceSizes?.ok && pieceSizes.data),
      ...(unique?.ok && unique.data),
    }

    // Exhibition membership. The client sends the full desired set, so this is
    // a diff rather than an append.
    //
    // The requested ids are intersected with exhibitions that still exist AND
    // belong to this artwork's owner. Both halves matter: an exhibition deleted
    // while the form was open would otherwise fail the whole save on a foreign
    // key, and without the ownership check a caller could curate their artwork
    // into someone else's show. Never trust the list the form sent.
    //
    // This only BUILDS the write list — nothing here touches the DB yet.
    // Every `prisma.exhibitionArtwork.update/create/delete(...)` call below
    // returns a lazy PrismaPromise that doesn't run until it's awaited or
    // handed to `$transaction`, so assembling `membershipOperations` is as
    // inert as any other in-memory diff. The actual write is deferred to
    // just before the response, after every fallible step below has had its
    // chance to reject the request — see the comment there for why.
    const membershipOperations: Prisma.PrismaPromise<unknown>[] = []
    if (Array.isArray(body.exhibitionIds)) {
      const requestedIds = [
        ...new Set(
          (body.exhibitionIds as unknown[]).filter(
            (value): value is string => typeof value === 'string',
          ),
        ),
      ]

      const ownedExhibitions = requestedIds.length
        ? await prisma.exhibition.findMany({
            where: { id: { in: requestedIds }, userId: existing.userId },
            select: { id: true },
          })
        : []
      const allowedIds = new Set(ownedExhibitions.map((e) => e.id))

      // The section per ticked exhibition. Absent → sections are left exactly
      // as they are. Entries for exhibitions that aren't ticked are ignored.
      // A section must belong to the exhibition it is filed under — checked
      // here, before any write is queued, so a bad id fails the whole save.
      const requestedSections = new Map<string, string | null>()
      if (body.exhibitionSections && typeof body.exhibitionSections === 'object') {
        for (const [exhibitionId, sectionId] of Object.entries(
          body.exhibitionSections as Record<string, unknown>,
        )) {
          if (!allowedIds.has(exhibitionId)) continue
          if (sectionId === null || typeof sectionId === 'string') {
            requestedSections.set(exhibitionId, sectionId || null)
          }
        }
      }
      const namedSectionIds = [...requestedSections.values()].filter((v): v is string => v !== null)
      if (namedSectionIds.length) {
        const found = await prisma.exhibitionSection.findMany({
          where: { id: { in: namedSectionIds } },
          select: { id: true, exhibitionId: true },
        })
        const ownerOf = new Map(found.map((s) => [s.id, s.exhibitionId]))
        for (const [exhibitionId, sectionId] of requestedSections) {
          if (sectionId !== null && ownerOf.get(sectionId) !== exhibitionId) {
            return NextResponse.json(
              { error: 'That section belongs to a different exhibition.' },
              { status: 400 },
            )
          }
        }
      }
      const sectionData = (exhibitionId: string) =>
        requestedSections.has(exhibitionId)
          ? { sectionId: requestedSections.get(exhibitionId) ?? null }
          : {}

      const rows = await prisma.exhibitionArtwork.findMany({
        where: { artworkId: id },
        select: { exhibitionId: true, wallId: true, showOnPage: true, sectionId: true },
      })

      // Membership is `showOnPage`, not row existence — a 3D-only row exists
      // but is not a member, and re-checking it must flip the flag rather than
      // create a duplicate the unique constraint would reject.
      const memberIds = new Set(rows.filter((r) => r.showOnPage).map((r) => r.exhibitionId))
      const rowByExhibition = new Map(rows.map((r) => [r.exhibitionId, r]))

      const touchedExhibitions = new Set<string>()
      for (const exhibitionId of allowedIds) {
        const row = rowByExhibition.get(exhibitionId)
        if (memberIds.has(exhibitionId)) {
          // Already on the page — only the section may have changed. Skip the
          // write when it hasn't, so echoing the GET back is a true no-op.
          const next = sectionData(exhibitionId)
          if ('sectionId' in next && next.sectionId !== row?.sectionId) {
            touchedExhibitions.add(exhibitionId)
            membershipOperations.push(
              prisma.exhibitionArtwork.update({
                where: { exhibitionId_artworkId: { exhibitionId, artworkId: id } },
                data: next,
              }),
            )
          }
          continue
        }
        if (row) {
          // Hung but unchecked until now: keep the coordinates, add the page.
          touchedExhibitions.add(exhibitionId)
          membershipOperations.push(
            prisma.exhibitionArtwork.update({
              where: { exhibitionId_artworkId: { exhibitionId, artworkId: id } },
              data: { showOnPage: true, ...sectionData(exhibitionId) },
            }),
          )
        } else {
          // Brand new membership: on the page, not hung anywhere.
          touchedExhibitions.add(exhibitionId)
          membershipOperations.push(
            prisma.exhibitionArtwork.create({
              data: { exhibitionId, artworkId: id, showOnPage: true, ...sectionData(exhibitionId) },
            }),
          )
        }
      }

      for (const row of rows) {
        if (!row.showOnPage || allowedIds.has(row.exhibitionId)) continue
        if (row.wallId !== null) {
          // Still hanging in the room — keep the placement and the styling,
          // just take it off the page. This is the rare 3D-only state.
          touchedExhibitions.add(row.exhibitionId)
          membershipOperations.push(
            prisma.exhibitionArtwork.update({
              where: {
                exhibitionId_artworkId: { exhibitionId: row.exhibitionId, artworkId: id },
              },
              data: { showOnPage: false },
            }),
          )
        } else {
          // Neither on the page nor in the room: nothing left worth keeping.
          touchedExhibitions.add(row.exhibitionId)
          membershipOperations.push(
            prisma.exhibitionArtwork.delete({
              where: {
                exhibitionId_artworkId: { exhibitionId: row.exhibitionId, artworkId: id },
              },
            }),
          )
        }
      }

      // docs/gallerists G2: an exhibition marked ready to publish (READY_STAGES) keeps its works as
      // they are, whoever changes the artwork — but the admin. Nothing has been written yet.
      if (touchedExhibitions.size > 0) {
        const lockedTouched = await prisma.exhibition.findFirst({
          where: { id: { in: [...touchedExhibitions] }, stage: { not: 'draft' } },
          select: { stage: true },
        })
        const locked = lockedTouched
          ? lockedExhibitionError(await getActor(), lockedTouched.stage)
          : null
        if (locked) return locked
        // G3: nor one that someone else is editing.
        const editingExhibition = await editLockError(await getActor(), 'exhibition', [
          ...touchedExhibitions,
        ])
        if (editingExhibition) return editingExhibition
      }
    }

    // The title changed the slug: the old address keeps working, sent on to the new one (AR-193).
    // Once the row is saved; best effort, never fails the save.
    const rememberOldSlug = async () => {
      if (slug && slug !== existing.slug) await recordSlugChange('artwork', existing.slug, id)
    }

    // docs/price-lock P1: the price per print, in the audit log when it is set or changed.
    const openPriceChange: PriceChange = { from: existing.printPriceCents, to: printPriceCents }

    // Try with new fields first
    // G3: the version again, in the write itself (a save that raced past the check above).
    const versioned = expectedVersion !== null
    const versionWhere = versioned ? { id, editVersion: expectedVersion } : { id }
    const versionBump = versioned ? { editVersion: { increment: 1 } } : {}
    try {
      const artwork = await prisma.artwork.update({
        where: versionWhere,
        data: {
          ...baseData,
          ...versionBump,
          hiddenFromExhibition:
            body.hiddenFromExhibition === true || body.hiddenFromExhibition === 'true',
        },
      })
      await rememberOldSlug()

      // Reconcile limited-edition variants (draft create/update/delete).
      // Publishing — which materializes edition numbers and locks the
      // artwork — is a separate explicit action (POST .../publish-edition).
      const variantPrices: PriceChange[] = []
      if (incomingVariants) {
        const saved = await saveLimitedVariants({
          artworkId: id,
          artworkPixels: {
            widthPx: existing.originalWidth ?? 0,
            heightPx: existing.originalHeight ?? 0,
          },
          variants: incomingVariants,
          livePriceChange,
        })
        if (!saved.ok) {
          return NextResponse.json({ error: saved.error }, { status: saved.status ?? 400 })
        }
        variantPrices.push(...saved.prices)
      }

      // Exhibition membership commits LAST, once nothing else in this
      // request can still fail. The route promises "one Save button, one
      // atomic write" — an artist watching a failed save must never find
      // the artwork already off an exhibition page it was only tentatively
      // unchecked from. `saveLimitedVariants` above is the last thing that
      // can 400 today, but the guarantee this ordering encodes is general:
      // membership is the final write in the handler, full stop, so any
      // fallible step added later is structurally forced to go above this
      // line rather than below it.
      if (membershipOperations.length > 0) await prisma.$transaction(membershipOperations)

      await auditArtworkUpdate(artwork, body)
      await recordPriceChanges(actor, artwork, [openPriceChange, ...variantPrices])
      if (unique?.ok) await unique.audit(artwork)
      return NextResponse.json(withoutOriginalLocation(actor, artwork))
    } catch (innerError) {
      if (versioned && isRecordNotFound(innerError)) return staleError()
      // If new field fails, try without it (fallback for schema mismatch)
      console.warn('[PUT /api/artworks/[id]] retrying without new fields:', errorName(innerError))
      const artwork = await prisma.artwork.update({
        where: versionWhere,
        data: { ...baseData, ...versionBump },
      })
      await rememberOldSlug()

      // Same ordering rule as the primary path above: membership commits
      // only after the artwork row itself is safely saved, so a fallback
      // that still fails here never leaves membership changed behind it.
      if (membershipOperations.length > 0) await prisma.$transaction(membershipOperations)

      await auditArtworkUpdate(artwork, body)
      await recordPriceChanges(actor, artwork, [openPriceChange])
      if (unique?.ok) await unique.audit(artwork)
      return NextResponse.json(withoutOriginalLocation(actor, artwork))
    }
  } catch (error) {
    console.error('[PUT /api/artworks/[id]] error:', errorName(error))
    return NextResponse.json({ error: 'Failed to update artwork' }, { status: 500 })
  }
}

/** A database error quotes the values it was given, and a piece's address is private: its kind only. */
const errorName = (error: unknown) => {
  const { name, code } = (error ?? {}) as { name?: string; code?: string }
  return [name, code].filter(Boolean).join(' ') || 'unknown'
}

/** One "Updated" per editing session of an artwork (docs/gallerists G1): field names only. */
async function auditArtworkUpdate(
  artwork: { id: string; title: string },
  body: Record<string, unknown>,
) {
  const fields = changedFields(body)
  if (fields.length === 0) return
  await recordAudit(
    await getActor(),
    {
      action: 'artwork.update',
      record: { type: 'artwork', id: artwork.id, label: artwork.title },
      details: { fields },
    },
    { coalesceMinutes: EDIT_COALESCE_MINUTES },
  )
}

// DELETE artwork (requires auth + ownership)
/** Shape stored in Exhibition.autofocusGroups (JSON, hence hand-typed here). */
type AutofocusGroupJson = { id: string; name: string; artworkIds: string[] }

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        title: true,
        // docs/price-lock P4: a work on sale is deleted only by the admin.
        editionLocked: true,
        uniqueEnabled: true,
        uniqueReview: true,
        imageUrl: true,
        originalImageUrl: true,
        soundUrl: true,
        videoUrl: true,
        // An Object's 3D model (docs/objects O4).
        modelUrl: true,
        // The private bucket's: a master since G5, a raw 3D scan (docs/gallerists G4, G5).
        originalKey: true,
        rawModelKey: true,
        // How an original is packed, and the insurer's approval (docs/unique-sales UQ8).
        packingPhotoKeys: true,
        packingApprovalKey: true,
        // Its extra images and videos: the rows cascade with the artwork, their files don't.
        media: { select: { url: true } },
      },
    })

    if (!artwork) {
      return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    }

    // Verify ownership
    const { error: authError } = await requireOwnership(artwork.userId)
    if (authError) return authError
    // Not a gallerist, not even as the artist (docs/gallerists; conservative, see its Questions).
    const actor = await getActor()
    if (!actor || !can(actor.role, 'artwork.delete')) {
      return forbidden('Only the artist or The Art Room can delete an artwork.')
    }
    // docs/price-lock P4 (Q-G10): a work on sale, only the admin; her Unblock (unblock-edition)
    // takes it off sale, and then its artist may delete it. A work with orders: nobody (below).
    if (
      (isOnSale(artwork) || isOriginalOnSale(artwork)) &&
      !can(actor.role, 'artwork.delete-on-sale')
    ) {
      return NextResponse.json({ error: ON_SALE_MESSAGES.delete }, { status: 409 })
    }

    // The row goes FIRST, files after. Orders reference the artwork with
    // `onDelete: Restrict`, so the delete of a work that has sold is refused —
    // and with the files removed first, that refusal came after the web image
    // and the print master were already gone.
    //
    // Strip the artwork from every exhibition's autofocus groups in the same
    // transaction. `autofocusGroups` is a JSON column holding raw artworkIds,
    // so no foreign key reaches inside it and the cascade cannot clean it —
    // without this, every exhibition that grouped this piece keeps a dead id
    // forever. Surgical on purpose: the group survives with its other members,
    // because losing one artwork is not a reason to lose the grouping.
    try {
      await prisma.$transaction(async (tx) => {
        const groupedIn = await tx.exhibition.findMany({
          where: { autofocusGroups: { not: Prisma.DbNull } },
          select: { id: true, autofocusGroups: true },
        })
        for (const ex of groupedIn) {
          const groups = ex.autofocusGroups as unknown as AutofocusGroupJson[] | null
          if (!Array.isArray(groups)) continue
          if (!groups.some((g) => Array.isArray(g?.artworkIds) && g.artworkIds.includes(id))) {
            continue
          }
          const cleaned = groups.map((g) => ({
            ...g,
            artworkIds: Array.isArray(g?.artworkIds)
              ? g.artworkIds.filter((aid) => aid !== id)
              : g?.artworkIds,
          }))
          await tx.exhibition.update({
            where: { id: ex.id },
            data: { autofocusGroups: cleaned as unknown as Prisma.InputJsonValue },
          })
        }
        // An Object leaves the floors it stood on (docs/objects O6; the pedestals stay).
        const floors = await tx.exhibition.findMany({
          where: { userId: artwork.userId, floorLayout: { not: Prisma.DbNull } },
          select: { id: true, floorLayout: true },
        })
        for (const ex of floors) {
          const layout = parseFloorLayout(ex.floorLayout)
          if (!floorArtworkIds(layout).includes(id)) continue
          const next = withoutArtwork(layout, id)
          await tx.exhibition.update({
            where: { id: ex.id },
            data: {
              floorLayout:
                next.items.length > 0
                  ? (next as unknown as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
            },
          })
        }
        await tx.artwork.delete({ where: { id } })
      })
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2003') {
        return NextResponse.json(
          { error: 'This artwork has orders, so it cannot be deleted.' },
          { status: 409 },
        )
      }
      throw error
    }

    // The row is gone; now its files. Each is best-effort: an orphaned file is
    // a cost, never a reason to report a completed delete as failed.
    //
    // The web image, the high-res original (the raw TIFF/PNG/JPEG, often tens
    // of MB — orphaned in R2 every time an artist removed a piece without
    // this), sound, video, the extra images and videos of its page, and its
    // whole render folder: the current render and whatever failed or replaced
    // renders left there.
    const deleteFile = async (url: string | null, what: string) => {
      if (!url) return
      try {
        await deleteFromR2(url)
      } catch (error) {
        console.warn(`Failed to delete ${what}:`, error)
      }
    }
    await deleteFile(artwork.imageUrl, 'image blob')
    try {
      await deleteArtworkPresentationFolder(artwork.id)
    } catch (error) {
      console.warn('Failed to delete print presentation files:', error)
    }
    await deleteFile(artwork.originalImageUrl, 'original image blob')
    await deleteFile(artwork.soundUrl, 'sound blob')
    await deleteFile(artwork.videoUrl, 'video blob')
    for (const { url } of artwork.media) await deleteFile(url, 'artwork media blob')
    // An Object's 3D model.
    await deleteFile(artwork.modelUrl, '3D model')
    for (const [key, what] of [
      [artwork.originalKey, 'private master'],
      [artwork.rawModelKey, 'raw 3D scan'],
      ...artwork.packingPhotoKeys.map((key) => [key, 'packing photo'] as const),
      [artwork.packingApprovalKey, 'packing approval'],
    ] as const) {
      if (!key) continue
      try {
        await deletePrivateR2Key(key)
      } catch (error) {
        console.warn(`Failed to delete ${what}:`, error)
      }
    }
    // Its upload links (no relation: they would only ever answer "doesn't work anymore").
    await prisma.originalUploadLink.deleteMany({ where: { artworkId: id } })

    await recordAudit(actor, {
      action: 'artwork.delete',
      record: { type: 'artwork', id, label: artwork.title },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[DELETE /api/artworks/[id]] error:', error)
    return NextResponse.json({ error: 'Failed to delete artwork' }, { status: 500 })
  }
}
