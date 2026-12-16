import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
} from '@playwright/test'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'

import { SALE_STAGES } from '@/lib/emails/originalSale'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { madridDate } from '@/lib/galleristCut/statementsView'
import prisma from '@/lib/prisma'
import { deletePrivateR2Key, getR2ObjectBuffer } from '@/lib/r2'
import { certificateDataOf, letterDataOf } from '@/lib/uniqueSales/saleDocumentData'
import { saleStageMessages } from '@/lib/uniqueSales/saleMail'

import {
  adminApi,
  setupGalleristFixture,
  signInAsGallerist,
  stopViewingAs,
  teardownGalleristFixture,
  type GalleristFixture,
} from './gallerist-helpers'
import { seedCookieConsent } from './consent-helpers'
import { signInWithCredentials } from './plain-admin-helpers'
import { publicBody } from './public-body'
import {
  approvedPiece,
  artistSaysYes,
  deleteSales,
  BUYER,
  CITY,
  dayFromToday,
  PDF,
  pickup,
  PRICE,
  STREET,
  useSaleTerms,
} from './unique-sale-helpers'

/**
 * The artist's side of an original's sale (docs/unique-sales UQ18, UQ19, UQ21): Studio › Sales lists
 * it, its page answers, keeps the pickup day, and packs it (a checklist, two steps of photos without
 * where they were taken, then "It's packed"). Whoever views the studio as the artist can do the same,
 * signed and logged as themselves. Never the buyer, where it goes, the address or a gallerist's cut.
 */

test.describe.configure({ mode: 'serial' })

const CUT = 20
const SALES = '/api/admin/unique-pieces/sales'
const studio = (id: string) => `/api/studio/original-sales/${id}`
const page = (id: string) => `/dashboard/sales/originals/${id}`

let fx: GalleristFixture
let artworkId: string
let owner: Awaited<ReturnType<typeof adminApi>>
let artist: BrowserContext
let other: BrowserContext
let gallerist: Awaited<ReturnType<typeof signInAsGallerist>>
let restoreTerms: () => Promise<void>

async function newSale(deliveryMethod = 'courier', piece = artworkId) {
  await approvedPiece(piece, { packingType: 'framed' })
  const res = await owner.request.post(SALES, {
    data: {
      artworkId: piece,
      buyer: BUYER,
      priceCents: PRICE,
      shippingCents: 4350,
      deliveryMethod,
      paymentMethod: 'bank_transfer',
      ...(deliveryMethod !== 'courier' && { riskNote: 'E2E the buyer carries it' }),
    },
  })
  expect(res.status(), await res.text()).toBe(200)
  return ((await res.json()) as { id: string }).id
}

const act = (api: APIRequestContext, id: string, data: Record<string, unknown>) =>
  api.post(studio(id), { data })
const move = (id: string, from: string, to: string) =>
  owner.request.post(`${SALES}/${id}`, { data: { action: 'move', from, to } })
const stored = (id: string) =>
  prisma.uniqueSale.findUniqueOrThrow({
    where: { id },
    include: { events: { orderBy: { at: 'asc' } } },
  })

/** A phone's photo: it says where it was taken. */
const phonePhoto = (background: string) =>
  sharp({ create: { width: 600, height: 400, channels: 3, background } })
    .withExifMerge({
      IFD0: { Make: 'E2E Phone' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '41/1 23/1 4117/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '2/1 10/1 11/1',
      },
    })
    .jpeg()
    .toBuffer()
const addPhoto = async (api: APIRequestContext, id: string, step: string) =>
  api.post(`${studio(id)}/files`, {
    multipart: {
      kind: 'photo',
      step,
      file: { name: 'phone.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto('#806040') },
    },
  })

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? 'http://localhost:3001'
  restoreTerms = await useSaleTerms()
  fx = await setupGalleristFixture()
  artworkId = fx.managedArtworkId
  const signInAs = async (userId: string) => {
    const password = `Artist-${fx.tag}-9!`
    const { email } = await prisma.user.update({
      where: { id: userId },
      data: {
        password: await bcrypt.hash(password, 10),
        published: true,
        pickupAddress: pickup('PT'),
        pickupAddressUpdatedAt: new Date(),
        galleristOriginalsCutPct: CUT,
      },
      select: { email: true },
    })
    return signInWithCredentials(browser, baseURL, { email: email as string, password })
  }
  artist = await signInAs(fx.managedId)
  other = await signInAs(fx.outsideId)
  gallerist = await signInAsGallerist(browser, baseURL, fx)
  owner = await adminApi(browser, baseURL)
})

test.afterAll(async () => {
  await restoreTerms?.()
  if (gallerist) {
    await gallerist.request.delete('/api/admin/impersonation?only=artist').catch(() => {})
    await gallerist.close()
  }
  if (owner) {
    await stopViewingAs(owner.request)
    await owner.close()
  }
  await artist?.close()
  await other?.close()
  await teardownGalleristFixture(fx)
})

test('Studio › Sales lists it for its artist, and its page answers; nobody else’s studio has it', async () => {
  const id = await newSale()
  const tab = await artist.newPage()
  await seedCookieConsent(tab)
  await tab.goto('/dashboard/sales')
  const originals = tab.getByRole('region', { name: 'Originals' })
  await expect(originals).toContainText(/Confirm by/)
  await expect(originals).toContainText(formatDisplayPrice((await stored(id)).artistCents))
  await originals.getByRole('link', { name: /E2E/ }).first().click()
  await expect(tab).toHaveURL(new RegExp(page(id)))

  // What the artist is sent, page and answers alike, never says who buys it or where it goes.
  const sale = await stored(id)
  for (const body of [
    await publicBody(artist.request, page(id)),
    await publicBody(artist.request, '/dashboard/sales'),
  ]) {
    for (const secret of [
      STREET,
      CITY,
      BUYER.name,
      BUYER.email,
      formatDisplayPrice(sale.galleryCents),
    ]) {
      expect(body).not.toContain(secret)
    }
  }
  expect((await tab.getByRole('main').innerText()).toLowerCase()).not.toContain('cut')

  // Another artist: not found, and can't answer.
  // (Next streams the studio page before it knows: the not-found page comes with a 200.)
  const foreign = await other.request.get(page(id))
  const foreignHtml = await foreign.text()
  expect(foreignHtml).toContain('This page doesn’t exist.')
  expect(foreignHtml).not.toContain(sale.ref)
  expect(
    (await act(other.request, id, { action: 'answer', answer: 'not_available' })).status(),
  ).toBe(404)

  const panel = tab.getByRole('region', { name: 'Is it still available?' })
  await panel.getByRole('button', { name: 'Yes, it’s available' }).click()
  await expect(panel.getByLabel('Packed and ready for pickup on')).toHaveAttribute(
    'min',
    dayFromToday(1),
  )
  await panel.getByLabel('Packed and ready for pickup on').fill(dayFromToday(4))
  await panel.getByRole('button', { name: 'Send my answer' }).click()
  await expect(tab.getByRole('main')).toContainText('Awaiting payment')
  const after = await stored(id)
  expect(after).toMatchObject({ status: 'awaiting_payment', artistAnswer: 'available' })
  expect(after.pickupDate?.toISOString().slice(0, 10)).toBe(dayFromToday(4))
  expect(after.events.at(-1)).toMatchObject({ actor: `artist:${fx.managedId}` })
  await tab.close()
})

test('their gallerist, viewing as them, answers for them: signed and logged as herself', async () => {
  const id = await newSale()
  // Not before she views the studio as them.
  expect(
    (await act(gallerist.request, id, { action: 'answer', answer: 'not_available' })).status(),
  ).toBe(404)
  const viewing = await gallerist.request.post('/api/admin/impersonation', {
    data: { userId: fx.managedId },
  })
  expect(viewing.status(), await viewing.text()).toBe(204)
  // Their originals, never their print sales.
  const sales = await publicBody(gallerist.request, '/dashboard/sales')
  expect(sales).toContain('Sales of originals')
  expect(sales).not.toContain('Every print of your work bought in our shop')

  const res = await act(gallerist.request, id, { action: 'answer', answer: 'not_available' })
  expect(res.status(), await res.text()).toBe(200)
  const sale = await stored(id)
  expect(sale).toMatchObject({ status: 'released', artistAnswer: 'not_available' })
  expect(sale.events.at(-1)?.actor).toBe(`gallerist:${fx.galleristId}`)
  const logged = await prisma.auditEvent.count({
    where: { action: 'sale.for-artist', actorId: fx.galleristId },
  })
  expect(logged).toBe(1)
  expect(
    (await gallerist.request.delete('/api/admin/impersonation?only=artist')).status(),
  ).toBeLessThan(300)
})

test('the pickup day: from tomorrow, until it’s ready for pickup', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  expect(
    (await act(artist.request, id, { action: 'pickup-day', pickupDate: madridDate() })).status(),
  ).toBe(400)
  expect(
    (await act(artist.request, id, { action: 'pickup-day', pickupDate: dayFromToday(6) })).status(),
  ).toBe(200)
  const sale = await stored(id)
  expect(sale.pickupDate?.toISOString().slice(0, 10)).toBe(dayFromToday(6))
  expect(sale.events.at(-1)?.message).toContain('Ready for pickup on')
  await prisma.uniqueSale.update({
    where: { id },
    data: { status: 'ready_for_pickup' },
    select: { id: true },
  })
  expect(
    (await act(artist.request, id, { action: 'pickup-day', pickupDate: dayFromToday(7) })).status(),
  ).toBe(409)
})

test('packing: once paid, every item and two photos of each step, without where they were taken', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  // Not before the buyer has paid.
  expect(
    (await act(artist.request, id, { action: 'tick', item: 'corners', checked: true })).status(),
  ).toBe(409)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)

  expect(
    (await act(artist.request, id, { action: 'tick', item: 'not-a-step', checked: true })).status(),
  ).toBe(400)
  const refused = await act(artist.request, id, { action: 'packed' })
  expect(refused.status()).toBe(409)
  expect(((await refused.json()) as { error: string }).error).toContain('photos of the work')

  // The owner can't skip it: no Ready for pickup before the artist's "It's packed".
  expect((await move(id, 'paid', 'packing')).status()).toBe(200)
  expect(
    ((await (await move(id, 'packing', 'ready_for_pickup')).json()) as { error: string }).error,
  ).toContain('packed')

  const tab = await artist.newPage()
  await seedCookieConsent(tab)
  await tab.goto(page(id))
  const packing = tab.getByRole('region', { name: 'Packing' })
  for (const step of ['work', 'work', 'parcel', 'parcel']) {
    const res = await addPhoto(artist.request, id, step)
    expect(res.status(), await res.text()).toBe(200)
  }
  const photos = (await stored(id)).packingPhotos as { key: string; step: string }[]
  expect(photos.map(({ step }) => step)).toEqual(['work', 'work', 'parcel', 'parcel'])
  // Saved again: what the phone wrote, where it was taken above all, is gone.
  const kept = await sharp(await getR2ObjectBuffer(photos[0].key)).metadata()
  expect(kept.exif).toBeUndefined()
  // Private: another artist and a visitor never see it.
  const photoId = photos[0].key
    .split('/')
    .pop()!
    .replace(/\.\w+$/, '')
  expect((await other.request.get(`${studio(id)}/files?photo=${photoId}`)).status()).toBe(404)
  expect((await owner.request.get(`${SALES}/${id}/file?packing=${photoId}`)).status()).toBe(200)

  await tab.reload()
  await expect(packing.getByRole('checkbox').first()).toBeVisible()
  for (const box of await packing.getByRole('checkbox').all()) {
    await box.check()
    await expect(box).toBeChecked()
  }
  await packing.getByRole('button', { name: 'It’s packed' }).click()
  await expect(packing).toContainText('Packed')
  const sale = await stored(id)
  expect(sale.packedAt).not.toBeNull()
  expect(sale.events.at(-1)?.message).toContain('Marked as packed')
  // Then it stays as it is.
  expect(
    (await act(artist.request, id, { action: 'tick', item: 'corners', checked: false })).status(),
  ).toBe(409)
  expect((await addPhoto(artist.request, id, 'work')).status()).toBe(409)

  // The owner sees it, and can now move it on once it's insured.
  expect(
    (await owner.request.patch(`${SALES}/${id}`, { data: { insuranceRef: 'E2E-SEC-9' } })).status(),
  ).toBe(200)
  expect((await move(id, 'packing', 'ready_for_pickup')).status()).toBe(200)
  await tab.close()
})

test('handed over in person: nothing to pack or photograph', async () => {
  const id = await newSale('collect')
  await artistSaysYes(artist.request, id)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  expect((await act(artist.request, id, { action: 'packed' })).status()).toBe(409)
  const body = await publicBody(artist.request, page(id))
  expect(body).toContain('The buyer collects it from you.')
  expect(body).not.toContain('It’s packed')
})

test('their invoice, once it has left; the documents they download are the gallery’s two only', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  const upload = () =>
    artist.request.post(`${studio(id)}/files`, {
      multipart: {
        kind: 'invoice',
        file: { name: 'E2E invoice.pdf', mimeType: 'application/pdf', buffer: PDF },
      },
    })
  expect((await upload()).status()).toBe(409)
  // Paid, it hasn't left yet: still not.
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  const early = await upload()
  expect(early.status()).toBe(409)
  expect(((await early.json()) as { error: string }).error).toContain('on its way')
  await prisma.uniqueSale.update({
    where: { id },
    data: { status: 'delivered' },
    select: { id: true },
  })
  expect((await upload()).status()).toBe(200)
  const sale = await stored(id)
  expect(sale.artistInvoiceAt).not.toBeNull()
  // An invoice isn't one of the two documents they open: its id finds nothing.
  const invoice = (sale.documents as { id: string; kind: string }[]).find(
    ({ kind }) => kind === 'artist_invoice',
  )!
  expect(
    (
      await artist.request.get(`${studio(id)}/files?document=${invoice.id}`, { maxRedirects: 0 })
    ).status(),
  ).toBe(404)
})

test('a piece our insurer approved: that packing comes first, with its photos', async () => {
  const id = await newSale()
  await prisma.artwork.update({
    where: { id: artworkId },
    data: {
      packingApprovedAt: new Date(),
      packingPlan: 'E2E two boxes, the corners in foam',
      packingPhotoKeys: ['e2e/packing/e2e-approved-1.jpg'],
    },
    select: { id: true },
  })
  try {
    await artistSaysYes(artist.request, id)
    expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
    const tab = await artist.newPage()
    await seedCookieConsent(tab)
    await tab.goto(page(id))
    const packing = tab.getByRole('region', { name: 'Packing' })
    await expect(packing).toContainText('E2E two boxes, the corners in foam')
    await expect(packing.getByRole('img', { name: 'Approved packing, 1' })).toHaveAttribute(
      'src',
      `/api/artworks/${artworkId}/packing?photo=e2e-approved-1`,
    )
    await expect(packing.getByRole('checkbox').first()).toHaveAccessibleName(
      'Packed exactly as in the packing our insurer approved',
    )
    await tab.close()
  } finally {
    await prisma.artwork.update({
      where: { id: artworkId },
      data: { packingApprovedAt: null, packingPlan: null, packingPhotoKeys: [] },
      select: { id: true },
    })
  }
})

type Doc = { id: string; kind: string; key: string; name: string }
const documentsOfSale = async (id: string) => ((await stored(id)).documents ?? []) as Doc[]
const makeDocuments = (id: string) =>
  owner.request.post(`${SALES}/${id}`, { data: { action: 'make-documents' } })

test('paid: the certificate and the thank-you letter, made once, for the artist and the record', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  expect((await documentsOfSale(id)).length).toBe(0)
  expect((await makeDocuments(id)).status()).toBe(409)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)

  const made = await documentsOfSale(id)
  expect(made.map(({ kind }) => kind).sort()).toEqual(['certificate', 'thank_you_letter'])
  const { ref, events } = await stored(id)
  const certificate = made.find(({ kind }) => kind === 'certificate')!
  const letter = made.find(({ kind }) => kind === 'thank_you_letter')!
  expect(certificate.name).toBe(`Certificate of authenticity, ${ref}.pdf`)
  expect(letter.name).toBe(`Thank-you letter, ${ref}.pdf`)
  expect(events.at(-1)).toMatchObject({ kind: 'document', actor: 'system' })

  const pdf = async (api: APIRequestContext, url: string) => {
    const link = await api.get(url, { maxRedirects: 0 })
    expect([302, 303, 307]).toContain(link.status())
    const file = await api.get(link.headers().location)
    return (await file.body()).subarray(0, 5).toString('latin1')
  }
  expect(await pdf(artist.request, `${studio(id)}/files?document=${certificate.id}`)).toBe('%PDF-')
  expect(await pdf(owner.request, `${SALES}/${id}/file?document=${letter.id}`)).toBe('%PDF-')
  expect(
    (
      await other.request.get(`${studio(id)}/files?document=${certificate.id}`, {
        maxRedirects: 0,
      })
    ).status(),
  ).toBe(404)
  const tab = await artist.newPage()
  await seedCookieConsent(tab)
  await tab.goto(page(id))
  const toPrint = tab.getByRole('region', { name: 'To print and put in the parcel' })
  await expect(
    toPrint.getByRole('link', { name: 'Certificate of authenticity (PDF)' }),
  ).toBeVisible()
  await expect(toPrint.getByRole('link', { name: 'Thank-you letter (PDF)' })).toBeVisible()
  await tab.close()

  // Made once: asked again, the same two.
  expect((await makeDocuments(id)).status()).toBe(200)
  expect((await documentsOfSale(id)).map(({ id }) => id)).toEqual(made.map(({ id }) => id))
  // Not made at payment: the record makes them.
  await Promise.all(made.map(({ key }) => deletePrivateR2Key(key)))
  await prisma.uniqueSale.update({ where: { id }, data: { documents: [] }, select: { id: true } })
  expect((await makeDocuments(id)).status()).toBe(200)
  expect((await documentsOfSale(id)).map(({ kind }) => kind).sort()).toEqual([
    'certificate',
    'thank_you_letter',
  ])
  // Nobody uploads one, nor makes them from the studio.
  const upload = await owner.request.post(`${SALES}/${id}/documents`, {
    multipart: {
      kind: 'certificate',
      file: { name: 'E2E fake.pdf', mimeType: 'application/pdf', buffer: PDF },
    },
  })
  expect(upload.status()).toBe(400)
  expect((await act(artist.request, id, { action: 'make-documents' })).status()).toBe(400)
})

test('the certificate knows nothing of the buyer, the letter their first name; the Sold email takes both to the artist alone', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  const sale = { ...(await stored(id)), paidAt: new Date() }
  const certificate = JSON.stringify(certificateDataOf(sale, null))
  const letter = letterDataOf({ ...sale, buyerName: 'Clara Weber' })
  expect(letter.buyerFirstName).toBe('Clara')
  for (const secret of [
    'Weber',
    BUYER.email,
    BUYER.phone,
    BUYER.address.line1,
    BUYER.address.postalCode,
    formatDisplayPrice(PRICE),
  ]) {
    expect(certificate).not.toContain(secret)
    expect(JSON.stringify(letter)).not.toContain(secret)
  }

  const files = [{ filename: 'E2E certificate.pdf', content: PDF }]
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  const [toArtist, toGallerist, ...rest] = await saleStageMessages(id, 'sold', files)
  expect(rest).toEqual([])
  expect(toArtist.attachments).toEqual(files)
  expect(toArtist.html).toContain('Attached:')
  expect(toArtist.html).toContain('photograph the work')
  expect(toGallerist.to).toBe(fx.galleristEmail)
  expect(toGallerist.attachments).toBeUndefined()
  // None to attach: the artist finds them on the page.
  const [without] = await saleStageMessages(id, 'sold')
  expect(without.attachments).toBeUndefined()
  expect(without.html).toContain('On the sale’s page:')
  // Only the Sold email carries them.
  const [shipped] = await saleStageMessages(id, 'shipped', files)
  expect(shipped.attachments).toBeUndefined()

  // Handed over in person: nothing to pack.
  const collected = await newSale('collect')
  await artistSaysYes(artist.request, collected)
  const [inPerson] = await saleStageMessages(collected, 'sold', files)
  expect(inPerson.subject).not.toContain('pack')
  expect(inPerson.html).toContain('hand both over with the work')
  expect(inPerson.html).not.toContain('photograph')
})

/** A browser on the gallerist's session. */
const galleristBrowser = async (browser: Browser) =>
  browser.newContext({
    baseURL: test.info().project.use.baseURL,
    storageState: await gallerist.request.storageState(),
  })

test('Gallerist › Sales: her artists’ originals in progress, what they do next, and their page as them', async ({
  browser,
}) => {
  const id = await newSale()
  const { piece } = await stored(id)
  const title = (piece as { title: string }).title
  // An artist she doesn't manage: never hers to see.
  const outside = await newSale('courier', fx.outsideArtworkId)
  const outsideTitle = ((await stored(outside)).piece as { title: string }).title
  const context = await galleristBrowser(browser)
  const tab = await context.newPage()
  await seedCookieConsent(tab)
  await tab.goto('/gallerist/sales')
  const originals = tab.getByRole('region', { name: 'Originals in progress' })
  await expect(originals).toContainText(title)
  await expect(originals).toContainText('answers by')
  await expect(originals).toContainText('Your cut is fixed when the buyer pays')
  await expect(originals.getByRole('listitem')).toHaveCount(1)
  await expect(originals).not.toContainText(outsideTitle)
  await deleteSales([fx.outsideArtworkId])
  // Nothing of the buyer, nor of where the piece is picked up, even in what the page carries.
  const html = await tab.content()
  for (const secret of [BUYER.name, BUYER.email, BUYER.phone, BUYER.address.line1, STREET, CITY]) {
    expect(html).not.toContain(secret)
  }

  await originals.getByRole('button', { name: /^Open as / }).click()
  await tab.waitForURL(`**${page(id)}`)
  await expect(tab.getByRole('main')).toContainText('Is it still available?')
  await context.request.delete('/api/admin/impersonation?only=artist')

  // Paid: her cut, fixed.
  await artistSaysYes(artist.request, id)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  // Never read unless asked for by name (src/lib/prisma.ts).
  const { galleristCents } = await prisma.uniqueSale.findUniqueOrThrow({
    where: { id },
    select: { galleristCents: true },
  })
  await tab.goto('/gallerist/sales')
  await expect(originals).toContainText(`Your cut ${formatDisplayPrice(galleristCents!)}`)
  await expect(originals).toContainText('packs it')
  await context.close()
})

test('her email opens her Sales, or her artists while she takes no cut', async ({ browser }) => {
  const id = await newSale()
  // The ask has no button; the next ones do.
  const [, withCut] = await saleStageMessages(id, 'confirmed')
  expect(withCut.to).toBe(fx.galleristEmail)
  expect(withCut.html).toContain('/gallerist/sales"')
  await prisma.user.update({
    where: { id: fx.galleristId },
    data: { galleristCutEnabled: false },
    select: { id: true },
  })
  try {
    const [, withoutCut] = await saleStageMessages(id, 'confirmed')
    expect(withoutCut.html).not.toContain('/gallerist/sales')
    expect(withoutCut.html).toContain('Open your artists')
    // No Sales page for her then.
    const context = await galleristBrowser(browser)
    const tab = await context.newPage()
    await tab.goto('/gallerist/sales')
    await tab.waitForURL((url) => !url.pathname.startsWith('/gallerist/sales'))
    await context.close()
  } finally {
    await prisma.user.update({
      where: { id: fx.galleristId },
      data: { galleristCutEnabled: true },
      select: { id: true },
    })
  }
})

test('nothing of the buyer, where it goes or her cut reaches the artist, at any stage', async () => {
  const id = await newSale()
  await artistSaysYes(artist.request, id)
  expect((await move(id, 'awaiting_payment', 'paid')).status()).toBe(200)
  const { galleristCents } = await prisma.uniqueSale.findUniqueOrThrow({
    where: { id },
    select: { galleristCents: true },
  })
  const cut = formatDisplayPrice(galleristCents!)
  // Everything the record knows by the end: on its way, tracked, delivered.
  await prisma.uniqueSale.update({
    where: { id },
    data: {
      status: 'delivered',
      insuranceRef: 'E2E-SEC-LEAK',
      carrier: 'E2E Carrier',
      trackingRef: 'E2E-TRACK-LEAK',
      shippedAt: new Date(),
      deliveredAt: new Date(),
      returnsUntil: new Date(Date.now() + 14 * 86_400_000),
    },
    select: { id: true },
  })
  const secrets = [
    BUYER.name,
    'Weber',
    BUYER.email,
    BUYER.phone,
    BUYER.address.line1,
    BUYER.address.postalCode,
    BUYER.address.city,
    'Germany',
    BUYER.deliveryNotes,
    'E2E-TRACK-LEAK',
  ]

  // Their pages, with everything they carry.
  const tab = await artist.newPage()
  await seedCookieConsent(tab)
  for (const path of ['/dashboard/sales', page(id)]) {
    await tab.goto(path)
    await expect(tab.getByRole('main')).toContainText(
      path === page(id) ? 'Your invoice' : 'Originals',
    )
    const html = await tab.content()
    for (const secret of [...secrets, cut]) expect(html, `${path}: ${secret}`).not.toContain(secret)
    expect(await tab.getByRole('main').innerText()).not.toMatch(/\bcut\b/i)
  }
  await tab.close()

  // Every email of every stage: the artist's has none of it; the gallerist's has her cut, never the buyer.
  for (const stage of SALE_STAGES) {
    const [toArtist, toGallerist] = await saleStageMessages(id, stage)
    expect(toArtist.reader).toBe('artist')
    for (const secret of [...secrets, cut]) {
      expect(toArtist.html, `${stage}: ${secret}`).not.toContain(secret)
    }
    for (const secret of secrets) {
      expect(toGallerist.html, `${stage}, hers: ${secret}`).not.toContain(secret)
    }
  }
})
