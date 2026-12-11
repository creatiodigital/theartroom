import { test, expect } from '@playwright/test'

import { confirmKey, isConfirmKey } from '@/lib/newsletter/confirmKey'
import { FORM_MAX_AGE_MS, issueFormToken, readFormToken } from '@/lib/newsletter/formToken'
import { inboxOf, networkOf, privateDomainOf } from '@/lib/newsletter/inbox'
import { newLinkToken } from '@/lib/newsletter/linkToken'
import { validateSubscribe } from '@/lib/newsletter/validateSubscribe'
import { signFeedbackToken } from '@/lib/feedback/feedbackToken'

/**
 * The newsletter form's rules against robots (docs/newsletter N4), Node only: no server, no
 * database, no mail. The routes' own checks are in newsletter-api.spec.ts.
 */

const SECRET = 'newsletter-rules-test-secret'
const NOW = 1_800_000_000_000
const token = (ageMs = 10_000) => issueFormToken(NOW - ageMs, SECRET)
const check = (body: unknown) => validateSubscribe(body, { now: NOW, secret: SECRET })
const valid = (extra: Record<string, unknown> = {}) => ({
  email: 'Someone@Example.com',
  website: '',
  token: token(),
  ...extra,
})
const DROPPED = { ok: false, drop: true }

test.describe('the form token', () => {
  test('works between 3 seconds and 2 hours old, and is never the same twice', () => {
    expect(readFormToken(token(3_000), NOW, SECRET)).toBeTruthy()
    expect(readFormToken(token(FORM_MAX_AGE_MS), NOW, SECRET)).toBeTruthy()
    expect(readFormToken(token(), NOW, SECRET)).not.toBe(readFormToken(token(), NOW, SECRET))
  })

  test('refuses one too young, too old, from the future, altered, or the feedback window’s', () => {
    const [opened, nonce, signature] = token().split('.')
    for (const bad of [
      token(2_999),
      token(FORM_MAX_AGE_MS + 1),
      token(-60_000),
      issueFormToken(NOW - 10_000, 'another secret'),
      `${Number(opened) - 5_000}.${nonce}.${signature}`,
      `${opened}.${'A'.repeat(22)}.${signature}`,
      signFeedbackToken(NOW - 10_000, SECRET),
      undefined,
      null,
      42,
      '',
      'abc',
    ]) {
      expect(readFormToken(bad, NOW, SECRET)).toBeNull()
    }
  })
})

test.describe('the form', () => {
  test('accepts an address, in one spelling', () => {
    expect(check(valid())).toMatchObject({ ok: true, email: 'someone@example.com' })
  })

  test('drops robots without telling them', () => {
    expect(check(valid({ website: 'https://spam.example' }))).toEqual(DROPPED)
    expect(check(valid({ token: undefined }))).toEqual(DROPPED)
    expect(check(valid({ token: token(1_000) }))).toEqual(DROPPED)
    expect(validateSubscribe(valid(), { now: NOW, secret: null })).toEqual(DROPPED)
    // Before its address is even looked at.
    expect(check(valid({ email: 'nonsense', token: 'x' }))).toEqual(DROPPED)
  })

  test('refuses anything that is not one plain address', () => {
    for (const email of [
      '',
      'someone',
      'someone@example',
      'a@example.com, b@example.com',
      'a@example.com;b@example.com',
      'Name <a@example.com>',
      '<script>@example.com',
      `${'a'.repeat(300)}@example.com`,
      ['a@example.com'],
      { $ne: null },
      null,
    ]) {
      expect(check(valid({ email }))).toEqual({ ok: false })
    }
    for (const body of [null, [], 'text', 7]) expect(check(body)).toEqual({ ok: false })
  })

  test('a line break can never add a header to the email', () => {
    const result = check(valid({ email: 'a@example.com\r\nBcc: victim@example.com' }))
    expect(result).toEqual({ ok: false })
  })
})

test.describe('the limits’ view of an address', () => {
  test('every spelling of one inbox counts as that inbox', () => {
    for (const email of [
      'jane.doe@gmail.com',
      'janedoe+1@gmail.com',
      'j.a.n.e.doe+x@googlemail.com',
    ]) {
      expect(inboxOf(email)).toBe('janedoe@gmail.com')
    }
    expect(inboxOf('jane.doe+news@studio.example')).toBe('jane.doe@studio.example')
    expect(inboxOf('+@studio.example')).toBe('+@studio.example')
  })

  test('a private domain has its own limit, a shared provider none', () => {
    expect(privateDomainOf('anything@studio.example')).toBe('studio.example')
    expect(privateDomainOf('jane@gmail.com')).toBeNull()
  })

  test('one IPv6 connection is one visitor, whichever of its addresses it uses', () => {
    const home = networkOf('2a0c:5a80:1:2:aaaa:bbbb:cccc:dddd')
    expect(networkOf('2a0c:5a80:0001:0002::1')).toBe(home)
    expect(networkOf('2A0C:5A80:1:2:1:1:1:1')).toBe(home)
    expect(networkOf('2a0c:5a80:1:3::1')).not.toBe(home)
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7')
    expect(networkOf('::ffff:203.0.113.7')).toBe('203.0.113.7')
  })
})

test('the confirmation key fits its own token alone', () => {
  const mine = newLinkToken()
  expect(isConfirmKey(mine, confirmKey(mine))).toBe(true)
  for (const bad of [confirmKey(newLinkToken()), mine, '', undefined, null, ['x']]) {
    expect(isConfirmKey(mine, bad)).toBe(false)
  }
})
