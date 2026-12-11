import { test, expect } from '@playwright/test'

import { newLinkToken } from '@/lib/newsletter/linkToken'
import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'

/**
 * Admin › Subscribers and Admin › Newsletter (docs/newsletter N5, N7): who may use them, deleting
 * one or many, the CSV, and an issue from blank to sent, read on the site and unsubscribed from.
 *
 * SKIP_EMAILS: no mail leaves, so a send only marks its people (and it is skipped, never run,
 * without that flag). Its own people on this run's made-up domain, and its own issues: all
 * removed afterwards.
 */

const RUN = Date.now()
const DOMAIN = `e2e-newsletter-admin-${RUN}.example`
const SUBJECT = `E2E newsletter ${RUN}`
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001'
const address = (name: string) => `${name}@${DOMAIN}`

const add = (name: string, status: 'pending' | 'subscribed' | 'unsubscribed') =>
  prisma.newsletterSubscriber.create({
    data: {
      email: address(name),
      status,
      source: 'footer',
      consentText: 'e2e',
      token: newLinkToken(),
      confirmedAt: status === 'pending' ? null : new Date(),
    },
  })

const left = async () =>
  (
    await prisma.newsletterSubscriber.findMany({
      where: { email: { endsWith: DOMAIN } },
      select: { email: true },
      orderBy: { email: 'asc' },
    })
  ).map((row) => row.email.split('@')[0])

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await Promise.all([
    add('one', 'subscribed'),
    add('two', 'subscribed'),
    add('three', 'subscribed'),
    add('reader', 'subscribed'),
    add('waiting', 'pending'),
    add('gone', 'unsubscribed'),
  ])
})

test.afterAll(async () => {
  await prisma.newsletterIssue.deleteMany({ where: { subject: { contains: SUBJECT } } })
  await prisma.newsletterSubscriber.deleteMany({ where: { email: { endsWith: DOMAIN } } })
})

const NOBODY = '00000000-0000-4000-8000-000000000000'
const ADMIN_ONLY = [
  ['DELETE', 'subscribers'],
  ['GET', 'subscribers/export'],
  ['POST', 'issues'],
  ['GET', `issues/${NOBODY}`],
  ['PUT', `issues/${NOBODY}`],
  ['DELETE', `issues/${NOBODY}`],
  ['POST', `issues/${NOBODY}/test`],
  ['POST', `issues/${NOBODY}/send`],
  ['POST', `issues/${NOBODY}/image`],
] as const

for (const [who, storageState] of [
  ['an artist', 'e2e/.auth/artist.json'],
  ['a visitor', { cookies: [], origins: [] }],
] as const) {
  test.describe(`${who}`, () => {
    test.use({ storageState: storageState as string })

    test(`${who} gets none of it`, async ({ page, request }) => {
      for (const [method, path] of ADMIN_ONLY) {
        const res = await request.fetch(`/api/admin/newsletter/${path}`, {
          method,
          headers: { origin: BASE },
        })
        expect([401, 403], `${method} ${path}`).toContain(res.status())
      }
      await seedCookieConsent(page)
      for (const path of ['/admin/subscribers', '/admin/newsletter']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: /^(Subscribers|Newsletter)$/ })).toHaveCount(
          0,
        )
      }
    })
  })
}

test.describe('an admin', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' })

  test.beforeEach(async ({ page }) => {
    await seedCookieConsent(page)
  })

  test('another site can’t use an admin’s session', async ({ request }) => {
    const res = await request.fetch(`/api/admin/newsletter/issues/${NOBODY}/send`, {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      data: { confirm: 'SEND' },
    })
    expect(res.status()).toBe(403)
  })

  test('deletes one person, or several, after asking', async ({ page }) => {
    await page.goto(`/admin/subscribers?q=${DOMAIN}`)
    const search = page.getByRole('searchbox').or(page.getByLabel('Search by email')).first()
    await search.fill(DOMAIN)
    await expect(page.getByText('4 subscribers')).toBeVisible()

    await page.getByLabel(`Select ${address('one')}`).check()
    await page.getByLabel(`Select ${address('two')}`).check()
    const selection = page.getByRole('region', { name: 'Selection' })
    await expect(selection).toContainText('2 selected')
    await selection.getByRole('button', { name: 'Delete…' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect(await left()).toContain('one')
    await selection.getByRole('button', { name: 'Delete…' }).click()
    await dialog.getByRole('button', { name: /^Delete/ }).click()
    await expect(page.getByText('2 subscribers deleted.')).toBeVisible()
    expect(await left()).toEqual(['gone', 'reader', 'three', 'waiting'])

    await page.getByRole('button', { name: `Actions for ${address('three')}` }).click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    await dialog.getByRole('button', { name: /^Delete/ }).click()
    await expect(page.getByText('Subscriber deleted.')).toBeVisible()
    expect(await left()).toEqual(['gone', 'reader', 'waiting'])

    // The audit log keeps how many, never an address.
    const logged = await prisma.auditEvent.findFirst({
      where: { action: 'subscribers.delete' },
      orderBy: { createdAt: 'desc' },
    })
    expect(JSON.stringify(logged)).not.toContain(DOMAIN)
  })

  test('exports the list, never a link token', async ({ request }) => {
    const res = await request.get('/api/admin/newsletter/subscribers/export')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-disposition']).toContain('attachment')
    expect(res.headers()['cache-control']).toBe('no-store')
    const csv = await res.text()
    expect(csv).toContain(`${address('reader')},Subscribed`)
    expect(csv).toContain(`${address('waiting')},Waiting to confirm`)
    expect(csv).toContain(`${address('gone')},Unsubscribed`)
    const { token } = await prisma.newsletterSubscriber.findUniqueOrThrow({
      where: { email: address('reader') },
    })
    expect(csv).not.toContain(token)
  })

  test('writes an issue, sends it once SEND is typed, and it can’t go out twice', async ({
    page,
    request,
    browser,
  }) => {
    test.skip(process.env.SKIP_EMAILS !== 'true', 'it would email real people')
    test.setTimeout(120_000)

    await page.goto('/admin/newsletter')
    await page.getByRole('button', { name: 'New issue' }).click()
    await page.getByRole('dialog').getByText('Blank', { exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Start' }).click()
    await page.waitForURL(/\/admin\/newsletter\/[0-9a-f-]{36}$/)
    const id = page.url().split('/').pop() ?? ''

    // No subject yet: said under the field, and nothing opens.
    const send = page.getByRole('button', { name: /^Send to \d+ subscribers?…$/ })
    await send.click()
    await expect(page.getByText('Add a subject first.')).toBeVisible()
    await page.getByLabel('Subject', { exact: true }).fill(SUBJECT)
    await page.getByRole('group', { name: 'Add' }).getByRole('button', { name: 'Heading' }).click()
    await page.getByRole('textbox', { name: 'Heading' }).fill('A new room')
    await expect(
      page.frameLocator('iframe[title="The email"]').getByText('A new room'),
    ).toBeVisible({ timeout: 15_000 })

    // Until it goes out, nobody but an admin reads it.
    const draft = await prisma.newsletterIssue.findUniqueOrThrow({ where: { id } })
    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const public_ = await visitor.newPage()
    expect((await public_.goto(`${BASE}/newsletter/${draft.slug}`))?.status()).toBe(404)

    const wrong = await request.post(`/api/admin/newsletter/issues/${id}/send`, {
      headers: { origin: BASE },
      data: { confirm: 'send' },
    })
    expect(wrong.status()).toBe(400)

    await send.click()
    const dialog = page.getByRole('dialog')
    const go = dialog.getByRole('button', { name: 'Send', exact: true })
    await expect(go).toBeDisabled()
    await dialog.getByRole('textbox').fill('SEND')
    await go.click()
    await expect(page.getByRole('link', { name: 'View on the site' })).toBeVisible({
      timeout: 30_000,
    })
    await expect
      .poll(async () => (await prisma.newsletterIssue.findUnique({ where: { id } }))?.status, {
        timeout: 30_000,
      })
      .toBe('sent')

    // To whoever is subscribed, and nobody else.
    const got = await prisma.newsletterDelivery.findMany({
      where: { issueId: id, subscriber: { email: { endsWith: DOMAIN } } },
      select: { status: true, subscriber: { select: { email: true, token: true } } },
    })
    expect(got.map((row) => [row.subscriber.email, row.status])).toEqual([
      [address('reader'), 'sent'],
    ])

    // A second Send, an edit and a delete are all refused.
    const again = await request.post(`/api/admin/newsletter/issues/${id}/send`, {
      headers: { origin: BASE },
      data: { confirm: 'SEND' },
    })
    expect(again.status()).toBe(409)
    const edit = await request.put(`/api/admin/newsletter/issues/${id}`, {
      headers: { origin: BASE },
      data: { subject: 'Changed', preheader: '', blocks: [] },
    })
    expect(edit.status()).toBe(409)
    const remove = await request.delete(`/api/admin/newsletter/issues/${id}`, {
      headers: { origin: BASE },
    })
    expect(remove.status()).toBe(404)

    // Its page on the site, and leaving from it counts on the issue.
    const { slug } = await prisma.newsletterIssue.findUniqueOrThrow({ where: { id } })
    expect((await public_.goto(`${BASE}/newsletter/${slug}`))?.status()).toBe(200)
    await expect(public_.getByRole('heading', { level: 1, name: SUBJECT })).toBeVisible()
    await expect(public_.getByRole('heading', { name: 'A new room' })).toBeVisible()
    await visitor.close()
    const one = await request.post(
      `/api/newsletter/unsubscribe?token=${got[0].subscriber.token}&issue=${slug}`,
      { form: { 'List-Unsubscribe': 'One-Click' } },
    )
    expect(one.status()).toBe(200)
    await page.reload()
    await expect(page.getByText('0 on our page · 1 in their mail app')).toBeVisible()

    await page.goto('/admin/newsletter')
    const row = page.getByRole('row').filter({ hasText: SUBJECT })
    await expect(row).toContainText('Sent')
    await expect(row).toContainText('Unsubscribed 1')
  })
})
