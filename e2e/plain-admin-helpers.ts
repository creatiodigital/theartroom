import { randomUUID } from 'node:crypto'

import type { Browser, BrowserContext } from '@playwright/test'
import bcrypt from 'bcryptjs'

import prisma from '@/lib/prisma'

/**
 * A throwaway admin who is NOT the super admin, signed in: for what only the super admin may do
 * (docs/unique-sales UQ2). The e2e admin account is the super admin. `close` removes the account
 * and what it wrote in the audit log.
 */
export async function signInAsPlainAdmin(browser: Browser, baseURL: string) {
  const tag = `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
  const email = `e2e-admin-${tag}@example.com`
  const password = `Admin-${tag}-9!`
  const user = await prisma.user.create({
    data: {
      name: 'E2E',
      lastName: `Admin ${tag}`,
      handler: `e2e-admin-${tag}`,
      email,
      biography: '',
      userType: 'admin',
      password: await bcrypt.hash(password, 10),
    },
    select: { id: true },
  })
  let context: BrowserContext | undefined
  const close = async () => {
    await context?.close()
    await prisma.auditEvent.deleteMany({ where: { actorId: user.id } })
    await prisma.user.delete({ where: { id: user.id } })
  }
  try {
    context = await signInWithCredentials(browser, baseURL, { email, password })
    const session = (await (await context.request.get('/api/auth/session')).json()) as {
      user?: { userType?: string }
    } | null
    if (session?.user?.userType !== 'admin')
      throw new Error('The e2e plain admin is not signed in.')
    return { id: user.id, page: await context.newPage(), request: context.request, close }
  } catch (error) {
    await close()
    throw error
  }
}

/**
 * A fresh browser context signed in as a throwaway account, with the credentials request the login
 * page itself ends with. Not through the page: its code step allows 5 sign-ins a minute, and
 * globalSetup and the gallerist fixture use them.
 */
export async function signInWithCredentials(
  browser: Browser,
  baseURL: string,
  { email, password }: { email: string; password: string },
): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  const { csrfToken } = (await (await context.request.get('/api/auth/csrf')).json()) as {
    csrfToken: string
  }
  await context.request.post('/api/auth/callback/credentials', {
    form: { csrfToken, email, password, callbackUrl: baseURL },
    maxRedirects: 0,
  })
  const session = (await (await context.request.get('/api/auth/session')).json()) as {
    user?: { id?: string }
  } | null
  if (!session?.user?.id) {
    await context.close()
    throw new Error(`Could not sign in as ${email}.`)
  }
  return context
}
