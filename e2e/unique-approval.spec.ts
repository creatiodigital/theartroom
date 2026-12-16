import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import bcrypt from 'bcryptjs'

import {
  renderOriginalApprovedEmail,
  renderOriginalSentBackEmail,
} from '@/lib/emails/originalReview'
import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'
import {
  adminApi,
  setupGalleristFixture,
  stopViewingAs,
  teardownGalleristFixture,
  viewAs,
  type GalleristFixture,
} from './gallerist-helpers'
import { signInAsPlainAdmin, signInWithCredentials } from './plain-admin-helpers'
import { putOriginalsOnSale } from './originals-switch'

/**
 * Admin › Sales › Unique pieces › To approve (docs/unique-sales UQ5): who approves a piece or sends
 * it back, what an approval needs, what the artist and their gallerist are told, and that nothing of
 * a piece is public before. A throwaway artist with a throwaway gallerist; the general commission on
 * originals is set for the run and put back after.
 */

test.describe.configure({ mode: 'serial' })

// Originals on sale to visitors while this runs (docs/unique-sales UQ16); the owner's value is put
// back after.
let restoreOriginalsSwitch: (() => Promise<void>) | undefined
test.beforeAll(async () => {
  restoreOriginalsSwitch = await putOriginalsOnSale()
})
test.afterAll(async () => {
  await restoreOriginalsSwitch?.()
})

const PRICE = 145_000
const GENERAL = 25
const CUT = 37.7
const STREET = 'E2E Rua Secreta 51207'
const CITY = 'E2E Vila Nova'
const NOTE = 'E2E-please-photograph-the-back-51207'

const ADDRESS = {
  contactName: 'E2E Ana',
  line1: STREET,
  city: CITY,
  postalCode: '4000-123',
  country: 'PT',
  phone: '+351 912 345 678',
  email: 'e2e-ship-from-51207@example.com',
  days: ['mon'],
  from: '10:00',
  to: '17:00',
  exit: 'elevator',
  vanCanPark: false,
}
const CARE = [
  'ready_to_hang',
  'hang_wire',
  'assembly_none',
  'indoor_only',
  'fragile_none',
  'matte',
  'unframed',
  'edges_painted',
  'signed_back',
  'condition_marks',
  'care:Dust with a dry soft brush only.',
]

let fx: GalleristFixture
let baseURL: string
let id: string
let slug: string
let artist: BrowserContext
let gallerist: BrowserContext
let visitor: BrowserContext
let owner: Awaited<ReturnType<typeof adminApi>>
let ownerId: string
let plainAdmin: Awaited<ReturnType<typeof signInAsPlainAdmin>>
let settingsBefore: { originalsCommissionPct: number | null } | null

const setCommission = (originalsCommissionPct: number | null) =>
  prisma.siteSettings.upsert({
    where: { id: 1 },
    update: { originalsCommissionPct },
    create: { id: 1, originalsCommissionPct },
    select: { id: true },
  })

const stored = () =>
  prisma.artwork.findUniqueOrThrow({
    where: { id },
    select: {
      uniqueReview: true,
      uniqueReviewNote: true,
      uniqueApprovedAt: true,
      uniqueApprovedById: true,
      editVersion: true,
      priceCents: true,
    },
  })

/** Complete, and waiting for approval. */
const setWaiting = (data: Record<string, unknown> = {}) =>
  prisma.artwork.update({
    where: { id },
    data: {
      uniqueEnabled: true,
      uniqueReview: 'submitted',
      uniqueSubmittedAt: new Date(),
      uniqueReviewNote: null,
      uniqueApprovedAt: null,
      uniqueApprovedById: null,
      priceCents: PRICE,
      commissionPctOverride: null,
      technique: '<p>Oil on linen</p>',
      heightCm: 80,
      widthCm: 60,
      depthCm: 3.5,
      weightKg: 2.4,
      packingType: 'unframed_canvas',
      displayCare: CARE,
      conditionNote: 'E2E a small scratch, top left',
      ...data,
    },
    select: { id: true },
  })

/** The fingerprint in the page the super admin opened: what an approval must name. */
const seen = async () => {
  const html = await (await owner.request.get(`/admin/unique-pieces/${id}`)).text()
  return /\bseen\\?":\\?"([0-9a-f]{64})/.exec(html)?.[1] ?? ''
}

const decide = (api: APIRequestContext, data: Record<string, unknown>) =>
  api.post(`/api/admin/unique-pieces/${id}/decision`, { data })
const approve = async (api: APIRequestContext) =>
  decide(api, { decision: 'approve', seen: await seen() })
const sendBack = (api: APIRequestContext, note: string = NOTE) =>
  decide(api, { decision: 'send-back', note })

const lastEvent = (action: string) =>
  prisma.auditEvent.findFirst({
    where: { recordId: id, action },
    orderBy: { createdAt: 'desc' },
    select: { actorId: true, details: true },
  })

test.beforeAll(async ({ browser }, testInfo) => {
  baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  settingsBefore = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { originalsCommissionPct: true },
  })
  await setCommission(GENERAL)
  fx = await setupGalleristFixture()
  id = fx.managedArtworkId
  slug = (await prisma.artwork.findUniqueOrThrow({ where: { id }, select: { slug: true } })).slug
  const password = `Artist-${fx.tag}-9!`
  const user = await prisma.user.update({
    where: { id: fx.managedId },
    data: {
      password: await bcrypt.hash(password, 10),
      published: true,
      galleristOriginalsCutPct: CUT,
      pickupAddress: ADDRESS,
      pickupAddressUpdatedAt: new Date(),
    },
    select: { email: true },
  })
  await prisma.auditEvent.create({
    data: {
      actorId: fx.managedId,
      actorName: 'E2E',
      actorRole: 'artist',
      action: 'artist.unique-terms',
      recordType: 'artist',
      recordId: fx.managedId,
    },
  })
  await prisma.artworkMedia.createMany({
    data: ['front', 'back', 'detail', 'room', 'marks'].map((role, order) => ({
      artworkId: id,
      kind: 'image',
      url: `https://example.invalid/${id}-${role}.jpg`,
      role,
      order,
    })),
  })
  artist = await signInWithCredentials(browser, baseURL, { email: user.email as string, password })
  gallerist = await signInWithCredentials(browser, baseURL, {
    email: fx.galleristEmail,
    password: fx.password,
  })
  visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  plainAdmin = await signInAsPlainAdmin(browser, baseURL)
  owner = await adminApi(browser, baseURL)
  const session = (await (await owner.request.get('/api/auth/session')).json()) as {
    user: { id: string }
  }
  ownerId = session.user.id
})

test.afterAll(async () => {
  if (settingsBefore) await setCommission(settingsBefore.originalsCommissionPct)
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await plainAdmin?.close()
  await artist?.close()
  await gallerist?.close()
  await visitor?.close()
  await teardownGalleristFixture(fx)
})

// ── Who decides ───────────────────────────────────────────────────────────

test('only the super admin approves a piece or sends it back', async () => {
  await setWaiting()
  const refusedFor = async (api: APIRequestContext, who: string) => {
    for (const ask of [approve, (a: APIRequestContext) => sendBack(a)]) {
      expect([401, 403], who).toContain((await ask(api)).status())
      expect(await stored(), who).toMatchObject({
        uniqueReview: 'submitted',
        uniqueReviewNote: null,
        uniqueApprovedAt: null,
      })
    }
  }
  await refusedFor(visitor.request, 'a visitor')
  await refusedFor(artist.request, 'the artist')
  await refusedFor(gallerist.request, 'the gallerist')
  expect((await viewAs(gallerist.request, fx.managedId)).ok()).toBe(true)
  await refusedFor(gallerist.request, 'the gallerist viewing as the artist')
  await refusedFor(plainAdmin.request, 'an admin who is not the super admin')
  // Viewing as the gallerist, the owner has what she has.
  expect((await viewAs(owner.request, fx.galleristId)).ok()).toBe(true)
  try {
    await refusedFor(owner.request, 'the super admin viewing as the gallerist')
  } finally {
    await stopViewingAs(owner.request)
  }
  expect((await decide(owner.request, { decision: 'publish' })).status()).toBe(400)
})

test('the pages are the admins’ own', async () => {
  await setWaiting({ imageUrl: `https://example.invalid/${id}-cover.jpg` })
  for (const path of ['/admin/unique-pieces', `/admin/unique-pieces/${id}`]) {
    const body = await (await owner.request.get(path)).text()
    expect(body, `the owner reads ${path}`).toContain(`${id}-cover.jpg`)
  }
  for (const context of [artist, gallerist, visitor]) {
    for (const path of ['/admin/unique-pieces', `/admin/unique-pieces/${id}`]) {
      const body = await (await context.request.get(path)).text()
      expect(body).not.toContain(`${id}-cover.jpg`)
      expect(body).not.toContain(CITY)
    }
    expect((await context.request.get('/api/admin/unique-pieces/count')).ok()).toBe(false)
  }
  // The owner viewing as a gallerist has what the gallerist has.
  expect((await viewAs(owner.request, fx.galleristId)).ok()).toBe(true)
  try {
    for (const path of ['/admin/unique-pieces', `/admin/unique-pieces/${id}`]) {
      const body = await (await owner.request.get(path)).text()
      expect(body, `viewing as the gallerist: ${path}`).not.toContain(`${id}-cover.jpg`)
    }
  } finally {
    await stopViewingAs(owner.request)
  }
})

// ── Sending it back ───────────────────────────────────────────────────────

test('sent back with a note, which the artist and their gallerist read', async () => {
  await setWaiting()
  expect((await sendBack(owner.request, '   ')).status()).toBe(400)
  expect((await sendBack(owner.request, 'x'.repeat(5001))).status()).toBe(400)
  expect((await stored()).uniqueReview).toBe('submitted')

  const response = await sendBack(owner.request, ` ${NOTE} `)
  expect(response.status(), await response.text()).toBe(200)
  const { told } = (await response.json()) as { told: { name: string; sent: boolean }[] }
  expect(told.map(({ sent }) => sent)).toEqual([true, true])
  expect(told.map(({ name }) => name)).toEqual([`E2E Managed ${fx.tag}`, `E2E Gallerist ${fx.tag}`])
  expect(await stored()).toMatchObject({
    uniqueReview: 'changes_requested',
    uniqueReviewNote: NOTE,
  })
  expect(await lastEvent('original.send-back')).toMatchObject({
    actorId: ownerId,
    details: { note: NOTE },
  })
  for (const api of [artist.request, gallerist.request]) {
    const { uniquePiece } = (await (await api.get(`/api/artworks/${id}`)).json()) as {
      uniquePiece: { review: string; reviewNote: string }
    }
    expect(uniquePiece).toMatchObject({ review: 'changes_requested', reviewNote: NOTE })
  }
  // Once: it is theirs now.
  expect((await sendBack(owner.request)).status()).toBe(409)
  expect((await approve(owner.request)).status()).toBe(409)

  // Sent again, the note is answered.
  const again = await artist.request.post(`/api/artworks/${id}/submit-original`)
  expect(again.status(), await again.text()).toBe(200)
  expect(await stored()).toMatchObject({ uniqueReview: 'submitted', uniqueReviewNote: null })
})

test('a gallerist whose access ended is not written to', async () => {
  await setWaiting()
  await prisma.user.update({
    where: { id: fx.galleristId },
    data: { galleristStatus: 'deactivated' },
    select: { id: true },
  })
  try {
    const { told } = (await (await sendBack(owner.request)).json()) as { told: { name: string }[] }
    expect(told.map(({ name }) => name)).toEqual([`E2E Managed ${fx.tag}`])
  } finally {
    await prisma.user.update({
      where: { id: fx.galleristId },
      data: { galleristStatus: 'active' },
      select: { id: true },
    })
  }
})

// ── What an approval needs ────────────────────────────────────────────────

test('not approved while something is missing, the commission isn’t set, or it isn’t waiting', async () => {
  const refused = async (why: string, status = 409) => {
    const response = await approve(owner.request)
    expect(response.status(), why).toBe(status)
    expect((await stored()).uniqueApprovedAt, why).toBeNull()
    return ((await response.json()) as { error: string }).error
  }
  // Edited while it waited.
  await setWaiting({ priceCents: null })
  expect(await refused('no price')).toContain('Your price')
  await setWaiting({ weightKg: null })
  expect(await refused('a step missing')).toContain('Still to do')
  expect((await stored()).uniqueReview).toBe('submitted')

  await setWaiting()
  await setCommission(null)
  try {
    expect(await refused('no commission set')).toContain('commission')
    // A rate for this piece is enough.
    await setWaiting({ commissionPctOverride: 30 })
    expect((await approve(owner.request)).status()).toBe(200)
  } finally {
    await setCommission(GENERAL)
  }

  await setWaiting({ uniqueReview: 'draft' })
  await refused('a draft')
  await setWaiting({ uniqueEnabled: false })
  await refused('switched off', 404)
})

test('not approved if it changed since it was opened', async () => {
  const changes: [string, () => Promise<unknown>][] = [
    ['its price', () => setWaiting({ priceCents: PRICE * 2 })],
    ['its condition', () => setWaiting({ conditionNote: 'E2E a tear' })],
    [
      'a photo',
      () =>
        prisma.artworkMedia.updateMany({
          where: { artworkId: id, role: 'back' },
          data: { url: `https://example.invalid/${id}-back-2.jpg` },
        }),
    ],
    ['the commission', () => setCommission(30)],
  ]
  try {
    for (const [what, change] of changes) {
      await setWaiting()
      const opened = await seen()
      await change()
      const response = await decide(owner.request, { decision: 'approve', seen: opened })
      expect(response.status(), what).toBe(409)
      expect((await stored()).uniqueReview, what).toBe('submitted')
    }
    expect((await decide(owner.request, { decision: 'approve' })).status()).toBe(409)
  } finally {
    await setCommission(GENERAL)
    await prisma.artworkMedia.updateMany({
      where: { artworkId: id, role: 'back' },
      data: { url: `https://example.invalid/${id}-back.jpg` },
    })
  }
})

// ── Nothing public before ─────────────────────────────────────────────────

test('nothing of a piece is public until it is approved', async () => {
  const paths = [`/api/artworks/by-slug/${slug}`, `/artworks/${slug}`, `/api/artworks/${id}`]
  const secrets = [`${id}-front.jpg`, NOTE, 'E2E a small scratch', STREET, CITY, '145000', '1,450']
  const leaks = async () => {
    const found: string[] = []
    for (const path of paths) {
      const body = await (await visitor.request.get(path)).text()
      found.push(...secrets.filter((secret) => body.includes(secret)).map((s) => `${path}: ${s}`))
    }
    return found
  }
  await setWaiting()
  expect(await leaks(), 'waiting').toEqual([])
  expect((await sendBack(owner.request)).status()).toBe(200)
  expect(await leaks(), 'sent back').toEqual([])
  await setWaiting()
  expect((await approve(owner.request)).status()).toBe(200)
  // Approved: its page shows it (UQ6, unique-public.spec.ts). The street and the note never do, and
  // the editor's own API gives a visitor nothing.
  const shown = await leaks()
  for (const path of [`/api/artworks/by-slug/${slug}`, `/artworks/${slug}`]) {
    for (const open of [`${id}-front.jpg`, 'E2E a small scratch', CITY]) {
      expect(shown).toContain(`${path}: ${open}`)
    }
  }
  expect(shown.filter((leak) => leak.endsWith(STREET) || leak.endsWith(NOTE))).toEqual([])
  expect(shown.filter((leak) => leak.startsWith(`/api/artworks/${id}`))).toEqual([])
})

// ── Approving it ──────────────────────────────────────────────────────────

test('approved: who and when, its price locked, and a page still open can’t save over it', async () => {
  await setWaiting()
  const { editVersion } = await stored()
  const response = await approve(owner.request)
  expect(response.status(), await response.text()).toBe(200)
  const after = await stored()
  expect(after).toMatchObject({ uniqueReview: 'approved', uniqueApprovedById: ownerId })
  expect(after.uniqueApprovedAt).not.toBeNull()
  expect(await lastEvent('original.approve')).toMatchObject({
    actorId: ownerId,
    details: { price: '€1,450' },
  })
  expect((await approve(owner.request)).status()).toBe(409)

  const save = (data: Record<string, unknown>) =>
    artist.request.put(`/api/artworks/${id}`, { data: { title: 'E2E late', ...data } })
  expect((await save({ unique: { enabled: true, priceCents: 100 } })).status()).toBe(409)
  // Their editor, opened before the approval: not even what isn't locked.
  expect((await save({ editVersion, unique: { conditionNote: 'E2E late' } })).status()).toBe(409)
  expect(await stored()).toMatchObject({ priceCents: PRICE, editVersion: after.editVersion })
})

// ── The emails ────────────────────────────────────────────────────────────

test('the emails say what to do, escape the note and never name the gallerist’s cut', () => {
  const shared = {
    artistName: 'Ana & Co',
    title: 'Salt <b>Garden</b>',
    artworkUrl: 'https://x.y/a',
  }
  for (const reader of ['artist', 'gallerist'] as const) {
    const back = renderOriginalSentBackEmail({
      ...shared,
      to: { name: 'Maria', reader },
      note: 'The <script>back</script>\nplease',
    })
    expect(back.subject).toContain('Salt <b>Garden</b>')
    expect(back.html).toContain('The &lt;script&gt;back&lt;/script&gt;<br>please')
    expect(back.html).not.toContain('<script>')
    expect(back.html).not.toContain('<b>Garden')
    expect(back.html).toContain('Send for approval')

    const approved = renderOriginalApprovedEmail({
      ...shared,
      to: { name: 'Maria', reader },
      priceCents: PRICE,
      commissionPct: GENERAL,
    })
    expect(approved.html).toContain('€1,450')
    expect(approved.html).toContain('€1,087.50')
    expect(`${back.html}${approved.html}`).not.toMatch(/\bcut\b/i)
    expect(approved.html).toContain(reader === 'artist' ? 'You earn' : 'Ana &amp; Co earns')
  }
})

// ── The pages ─────────────────────────────────────────────────────────────

const ownerContext = (browser: import('@playwright/test').Browser) =>
  browser.newContext({ baseURL, storageState: 'e2e/.auth/admin.json' })

const openPage = async (context: BrowserContext, path: string): Promise<Page> => {
  const page = await context.newPage()
  await seedCookieConsent(page)
  await page.goto(path)
  return page
}

test('To approve: the super admin opens a piece, sends it back, then approves it', async ({
  browser,
}) => {
  await setWaiting()
  const context = await ownerContext(browser)
  try {
    const page = await openPage(context, '/admin/unique-pieces')
    const title = `E2E managed-work-${fx.tag}`
    await expect(page.getByRole('tab', { name: /^To approve \d+$/ })).toBeVisible()
    const menuItem = page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: /Unique pieces/ })
    const menuCounts = async () => {
      const count = await prisma.artwork.count({
        where: { uniqueEnabled: true, uniqueReview: 'submitted' },
      })
      if (count === 0) await expect(menuItem).not.toContainText('to approve')
      else await expect(menuItem).toContainText(new RegExp(`\\b${count} pieces? to approve`))
    }
    await menuCounts()
    const row = page.getByRole('row').filter({ hasText: title })
    await expect(row).toContainText('€1,450')
    await row.getByRole('link', { name: 'Review' }).click()

    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    const main = page.getByRole('main')
    for (const text of [
      '€1,087.50',
      'Buy original, with its price shown',
      'Oil on linen',
      'Ready to hang',
      'E2E a small scratch',
      CITY,
    ]) {
      await expect(main).toContainText(text)
    }
    // The city is enough to decide; the street isn't shown.
    expect(await page.content()).not.toContain(STREET)
    await expect(main.getByRole('img', { name: 'Front' })).toHaveCount(1)

    await main.getByRole('button', { name: 'Send back…' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Send back' }).click()
    await expect(dialog).toContainText('Write a note first.')
    await dialog.getByRole('textbox').fill(NOTE)
    await dialog.getByRole('button', { name: 'Send back' }).click()
    await expect(page.getByText('got an email')).toBeVisible()
    await expect(main.getByRole('button', { name: 'Approve…' })).toHaveCount(0)
    expect((await stored()).uniqueReview).toBe('changes_requested')
    await menuCounts()

    // The artist, in the section.
    await prisma.editLock.deleteMany({ where: { recordId: id } })
    const editor = await openPage(artist, `/dashboard/artworks/${id}/edit`)
    const section = editor.getByRole('region', { name: 'Sell as unique piece' })
    await expect(section).toContainText(`From The Art Room: ${NOTE}`)
    await expect(editor.getByText('Original · Changes requested')).toBeVisible()
    await editor.close()

    await setWaiting()
    await page.reload()
    await main.getByRole('button', { name: 'Approve…' }).click()
    await expect(dialog).toContainText('Buyers pay €1,450')
    await dialog.getByRole('button', { name: 'Approve' }).click()
    await expect(page.getByText('got an email')).toBeVisible()
    await expect(main.getByText('On sale', { exact: true }).first()).toBeVisible()
    expect((await stored()).uniqueReview).toBe('approved')

    await page.goto('/admin/unique-pieces')
    await expect(page.getByRole('tab', { name: /^To approve \d+$/ })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('another admin reads a piece, without its address or the buttons', async () => {
  // Over the cap, whose price buyers never see.
  const { originalsBuyNowCapCents } = await prisma.siteSettings.findUniqueOrThrow({
    where: { id: 1 },
    select: { originalsBuyNowCapCents: true },
  })
  await setWaiting({ priceCents: originalsBuyNowCapCents + 100 })
  await plainAdmin.page.goto(`/admin/unique-pieces/${id}`)
  const main = plainAdmin.page.getByRole('main')
  await expect(main).toContainText('Inquire to buy, with no price shown')
  await expect(main).toContainText('Only the super admin can approve it or send it back.')
  await expect(main.getByRole('button', { name: /Approve|Send back/ })).toHaveCount(0)
  expect(await plainAdmin.page.content()).not.toContain(CITY)
})
