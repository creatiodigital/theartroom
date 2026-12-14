import type { APIRequestContext } from '@playwright/test'

/**
 * What a visitor is sent, without Sentry's trace numbers: they are random, and now and then hold the
 * very digits a test makes sure aren't there.
 */
export async function publicBody(request: APIRequestContext, path: string): Promise<string> {
  const body = await (await request.get(path)).text()
  return body
    .replace(/<meta name="(sentry-trace|baggage)"[^>]*>/g, '')
    .replace(/sentry-[a-z_]+=[^,"\\&]*/g, '')
}
