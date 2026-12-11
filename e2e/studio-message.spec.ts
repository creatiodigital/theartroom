import { test, expect, type APIRequestContext } from '@playwright/test'

import { ADMIN_EMAIL_TO } from '@/lib/emails/recipients'
import prisma from '@/lib/prisma'
import { buildStudioMessageEmail } from '@/lib/emails/studioMessageAdminNotification'
import {
  STUDIO_MESSAGE_MAX_LENGTH,
  validateStudioMessage,
} from '@/lib/studioMessage/validateStudioMessage'

import { getArtistCredentials } from './auth-helpers'

/**
 * The studio's "Send us a message" (docs/artist-sales/README.md, S4): the rule and the email in
 * Node, then the route. The dev server runs with SKIP_EMAILS, so the route sends nothing; the
 * email it would send, Reply-To included, is the one built here.
 */

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3001'

const post = (request: APIRequestContext, body: unknown, headers: Record<string, string> = {}) =>
  request.post('/api/studio/message', {
    headers: { origin: BASE, 'content-type': 'application/json', ...headers },
    data: typeof body === 'string' ? body : JSON.stringify(body),
  })

test.describe('validateStudioMessage', () => {
  test('keeps the text, sanitized and trimmed', () => {
    expect(validateStudioMessage({ message: '  Hello​\r\nWhen is my payout?\u0007 ' })).toEqual({
      ok: true,
      message: 'Hello\nWhen is my payout?',
    })
  })

  test('refuses an empty, blank, too long or misshapen message', () => {
    for (const body of [
      null,
      [],
      'text',
      {},
      { message: 42 },
      { message: '' },
      { message: ' \n​ ' },
      { message: 'a'.repeat(STUDIO_MESSAGE_MAX_LENGTH + 1) },
    ]) {
      expect(validateStudioMessage(body)).toMatchObject({ ok: false, status: 400 })
    }
  })
})

test.describe('the email to the gallery', () => {
  const args = {
    message: 'Hello <b>there</b>\nSecond line',
    artist: { name: 'Jane Doe', email: 'jane@example.com', handler: 'jane-doe' },
    sentBy: null,
    sentAt: new Date('2026-11-30T10:00:00Z'),
  }

  test('goes to the gallery with Reply-To = the artist', () => {
    const email = buildStudioMessageEmail(args)
    expect(email.to).toBe(ADMIN_EMAIL_TO)
    expect(email.replyTo).toBe('jane@example.com')
    expect(email.subject).toBe('Message from Jane Doe')
    expect(email.text).toContain('Hello <b>there</b>\nSecond line')
    expect(email.text).toContain('Email: jane@example.com')
    expect(email.text).toContain('/admin/users?type=artists')
    expect(email.text).toContain('/artists/jane-doe')
    expect(email.text).not.toContain('Sent by')
    expect(email.html).toContain('Hello &lt;b&gt;there&lt;/b&gt;<br>Second line')
    expect(email.html).not.toContain('<b>there</b>')
  })

  test('escapes the artist’s name in the heading', () => {
    const email = buildStudioMessageEmail({
      ...args,
      artist: { ...args.artist, name: 'Ana <i>&</i> Bo' },
    })
    expect(email.html).toContain('Message from Ana &lt;i&gt;&amp;&lt;/i&gt; Bo')
    expect(email.html).not.toContain('<i>&</i>')
  })

  test('says when an admin sent it as the artist; a name never breaks the subject line', () => {
    const email = buildStudioMessageEmail({
      ...args,
      artist: { ...args.artist, name: 'Jane\r\nBcc: x@example.com' },
      sentBy: { name: 'Admin Person', email: 'admin@example.com' },
    })
    expect(email.replyTo).toBe('jane@example.com')
    expect(email.subject).not.toMatch(/[\r\n]/)
    expect(email.text).toContain(
      'Sent by: Admin Person (admin@example.com), an admin viewing the studio as this artist',
    )
  })

  test('from a gallerist (the guide’s Tell us): says Gallerist and links Admin › Gallerists', () => {
    const email = buildStudioMessageEmail({
      ...args,
      artist: { ...args.artist, role: 'gallerist' },
      sentBy: { name: 'Admin Person', email: null },
    })
    expect(email.text).toContain('Gallerist: Jane Doe')
    expect(email.text).not.toContain('Artist: ')
    expect(email.text).toContain('/admin/gallerists')
    expect(email.text).not.toContain('/admin/users?type=artists')
    expect(email.text).toContain('an admin viewing the gallerist pages as this gallerist')
    expect(email.html).toContain('Gallerists in the admin')
  })
})

test.describe('POST /api/studio/message', () => {
  test('signed out: 401', async ({ request }) => {
    const res = await post(request, { message: 'Hello' })
    expect(res.status()).toBe(401)
  })

  test.describe('as an artist', () => {
    test.use({ storageState: 'e2e/.auth/artist.json' })

    // A fresh limit for the e2e artist, so runs close together never meet a 429 from earlier ones.
    test.beforeAll(async () => {
      const artist = await prisma.user.findUnique({
        where: { email: getArtistCredentials().email },
        select: { id: true },
      })
      if (!artist) throw new Error('The e2e artist is not in the database.')
      await prisma.rateLimit.deleteMany({
        where: { key: { in: [`studio-message:${artist.id}`, `studio-message-day:${artist.id}`] } },
      })
    })

    test('a message that can’t be sent never uses up the limit; too long says so', async ({
      request,
    }) => {
      for (let i = 0; i < 6; i++) expect((await post(request, { message: ' ' })).status()).toBe(400)
      const long = await post(request, { message: 'a'.repeat(STUDIO_MESSAGE_MAX_LENGTH + 1) })
      expect(long.status()).toBe(400)
      expect(await long.json()).toEqual({
        error: `Your message is too long. Please keep it under ${STUDIO_MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters.`,
      })
    })

    test('refuses another site, a form post and an empty message', async ({ request }) => {
      expect(
        (await post(request, { message: 'Hi' }, { origin: 'https://evil.example' })).status(),
      ).toBe(403)
      expect(
        (
          await post(request, 'message=Hi', { 'content-type': 'application/x-www-form-urlencoded' })
        ).status(),
      ).toBe(415)
      expect((await post(request, { message: '   ' })).status()).toBe(400)
    })

    test('sends the message', async ({ request }) => {
      const res = await post(request, { message: 'A question from the e2e suite.' })
      expect(res.status()).toBe(200)
      expect(await res.json()).toEqual({ success: true })
      expect(res.headers()['cache-control']).toContain('no-store')
    })
  })

  test.describe('as an admin in their own studio (not an artist)', () => {
    test.use({ storageState: 'e2e/.auth/admin.json' })

    test('403', async ({ request }) => {
      expect((await post(request, { message: 'Hello' })).status()).toBe(403)
    })
  })
})
