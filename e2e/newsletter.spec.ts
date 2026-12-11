import { randomInt } from 'node:crypto'

import { test, expect, type APIRequestContext } from '@playwright/test'

import { feedbackSecret } from '@/lib/feedback/feedbackToken'
import { confirmKey } from '@/lib/newsletter/confirmKey'
import { issueFormToken } from '@/lib/newsletter/formToken'
import { newLinkToken } from '@/lib/newsletter/linkToken'
import prisma from '@/lib/prisma'

import { seedCookieConsent } from './consent-helpers'

/**
 * The newsletter's form and links (docs/newsletter N2–N4) against the dev server (SKIP_EMAILS: no
 * mail leaves): what a robot, a stranger or a mail scanner can't do, and the way through for a
 * person. Every row lives on this run's own made-up domain and is deleted at the end; every
 * request carries its own made-up client address. The rules are in newsletter-rules.spec.ts.
 */

const DOMAIN = `e2e-newsletter-${Date.now()}.example`
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001'
const fakeIp = () => `198.51.100.${randomInt(1, 255)}.${randomInt(1, 1_000_000)}`
const address = (name: string) => `${name}@${DOMAIN}`

/** A token the server signed 5 s ago (the runner shares its secret via .env.local). */
const formToken = () => {
  const secret = feedbackSecret()
  if (!secret) throw new Error('AUTH_SECRET missing from the test env')
  return issueFormToken(Date.now() - 5_000, secret)
}

const post = (
  request: APIRequestContext,
  action: string,
  data: unknown,
  { ip = fakeIp(), headers = {} }: { ip?: string; headers?: Record<string, string> } = {},
) =>
  request.post(`/api/newsletter/${action}`, {
    headers: { origin: BASE, 'content-type': 'application/json', 'x-real-ip': ip, ...headers },
    data: JSON.stringify(data),
  })

const statusOf = async (email: string) =>
  (await prisma.newsletterSubscriber.findUnique({ where: { email }, select: { status: true } }))
    ?.status

const onFile = () => prisma.newsletterSubscriber.count({ where: { email: { endsWith: DOMAIN } } })

const add = (name: string, status: 'pending' | 'subscribed' | 'unsubscribed', daysOld = 0) =>
  prisma.newsletterSubscriber.create({
    data: {
      email: address(name),
      status,
      source: 'footer',
      consentText: 'e2e',
      token: newLinkToken(),
      createdAt: new Date(Date.now() - daysOld * 86_400_000),
    },
  })

/** The confirmation is prepared after the answer: long enough for one that shouldn't happen. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1_500))

test.afterAll(async () => {
  await prisma.newsletterSubscriber.deleteMany({ where: { email: { endsWith: DOMAIN } } })
})

test.describe.configure({ mode: 'serial' })

test('refuses another site, another content type and an oversized message', async ({ request }) => {
  const body = { email: address('outside'), website: '', token: formToken() }
  const evil = await post(request, 'subscribe', body, {
    headers: { origin: 'https://evil.example' },
  })
  expect(evil.status()).toBe(403)
  const text = await post(request, 'subscribe', body, { headers: { 'content-type': 'text/plain' } })
  expect(text.status()).toBe(415)
  const big = await post(request, 'subscribe', { ...body, extra: 'x'.repeat(3_000) })
  expect(big.status()).toBe(413)
  expect(await onFile()).toBe(0)
})

test('answers robots like people, and stores nothing', async ({ request }) => {
  const fresh = await (await request.get('/api/newsletter/subscribe')).json()
  for (const body of [
    { email: address('honeypot'), website: 'x', token: formToken() },
    { email: address('quick'), website: '', token: fresh.token },
    { email: address('tokenless'), website: '' },
  ]) {
    const res = await post(request, 'subscribe', body)
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual({ success: true })
  }
  await settle()
  expect(await onFile()).toBe(0)
})

test('one opening of the form sends one address, and one inbox gets one email', async ({
  request,
}) => {
  const token = formToken()
  await post(request, 'subscribe', { email: address('first'), website: '', token })
  await expect.poll(() => statusOf(address('first'))).toBe('pending')
  // The same opening again, then another spelling of the same inbox: both answered, neither kept.
  const again = await post(request, 'subscribe', { email: address('second'), website: '', token })
  expect(await again.json()).toEqual({ success: true })
  await post(request, 'subscribe', { email: address('first+1'), website: '', token: formToken() })
  await settle()
  expect(await statusOf(address('second'))).toBeUndefined()
  expect(await statusOf(address('first+1'))).toBeUndefined()
})

test('tells someone already on the list, but never a robot', async ({ request }) => {
  await add('member', 'subscribed')
  const ask = async (body: object) =>
    (await post(request, 'subscribe', { email: address('member'), website: '', ...body })).json()
  expect(await ask({ token: formToken() })).toEqual({ success: true, subscribed: true })
  expect(await ask({ token: formToken(), website: 'x' })).toEqual({ success: true })
  expect(await statusOf(address('member'))).toBe('subscribed')
})

test('stops one visitor at 3 a minute, also from many IPv6 addresses', async ({ request }) => {
  const block = `2001:db8:${randomInt(1, 65_535).toString(16)}:${randomInt(1, 65_535).toString(16)}`
  const statuses: number[] = []
  for (let i = 1; i <= 4; i += 1) {
    const body = { email: address(`visitor${i}`), website: '', token: formToken() }
    statuses.push((await post(request, 'subscribe', body, { ip: `${block}::${i}` })).status())
  }
  expect(statuses).toEqual([200, 200, 200, 429])
})

test('only the confirmation email’s link confirms', async ({ request }) => {
  const { token } = await add('waiting', 'pending')
  // A newsletter someone was forwarded carries this token alone.
  expect((await post(request, 'confirm', { token })).status()).toBe(410)
  const stranger = { token, key: confirmKey(newLinkToken()) }
  expect((await post(request, 'confirm', stranger)).status()).toBe(410)
  expect(await statusOf(address('waiting'))).toBe('pending')
  expect((await post(request, 'confirm', { token, key: confirmKey(token) })).status()).toBe(200)
  expect(await statusOf(address('waiting'))).toBe('subscribed')

  const late = await add('late', 'pending', 8)
  const key = confirmKey(late.token)
  expect((await post(request, 'confirm', { token: late.token, key })).status()).toBe(410)
  expect(await statusOf(address('late'))).toBe('pending')
})

test('a mail scanner never unsubscribes; the mail app’s button does, at once', async ({
  request,
}) => {
  const { token } = await add('reader', 'subscribed')
  const link = `/api/newsletter/unsubscribe?token=${token}`
  const opened = await request.get(link)
  expect(opened.url()).toContain('/newsletter/unsubscribe')
  expect(await statusOf(address('reader'))).toBe('subscribed')

  const tap = { form: { 'List-Unsubscribe': 'One-Click' } }
  expect((await request.post(link, tap)).status()).toBe(200)
  expect(await statusOf(address('reader'))).toBe('unsubscribed')
  // A second tap, and a made-up link, get the same answer.
  expect((await request.post(link, tap)).status()).toBe(200)
  const unknown = `/api/newsletter/unsubscribe?token=${newLinkToken()}`
  expect((await request.post(unknown, tap)).status()).toBe(200)
})

test('a person subscribes in the footer, confirms, and leaves', async ({ page, context }) => {
  await seedCookieConsent(page)
  await context.setExtraHTTPHeaders({ 'x-real-ip': fakeIp() })
  const email = address('person')
  await page.goto('/contact')
  const field = page.getByPlaceholder('Your email address')
  await field.fill('not an address')
  await field.press('Enter')
  await expect(page.getByText('Please enter a valid email address.')).toBeVisible()
  await field.fill(email)
  await field.press('Enter')
  await expect(page.getByText('Check your inbox')).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => statusOf(email)).toBe('pending')

  const { token } = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } })
  await page.goto(`/newsletter/confirm?token=${token}&key=${confirmKey(token)}`)
  await expect(page.getByRole('heading', { name: 'You’re subscribed' })).toBeVisible()
  expect(page.url()).not.toContain('token')
  expect(await statusOf(email)).toBe('subscribed')

  // Once more, by someone who forgot: told so on the page, and no email claimed.
  await page.goto('/contact')
  await field.fill(email)
  await field.press('Enter')
  await expect(page.getByText('You’re already subscribed')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Check your inbox')).toHaveCount(0)

  await page.goto(`/newsletter/unsubscribe?token=${token}`)
  const leave = page.getByRole('button', { name: 'Unsubscribe', exact: true })
  await expect(leave).toBeVisible()
  expect(page.url()).not.toContain('token')
  expect(await statusOf(email)).toBe('subscribed')
  await leave.click()
  await expect.poll(() => statusOf(email)).toBe('unsubscribed')
})
