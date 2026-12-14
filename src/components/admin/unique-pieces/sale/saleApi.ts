const FAILED = 'Something went wrong. Please try again.'

/** One change to a sale, sent to the server: its answer, or what it said no to. */
export async function sendSale<T = unknown>(
  path: string,
  method: 'POST' | 'PATCH',
  body: Record<string, unknown> | FormData,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const form = body instanceof FormData
  try {
    const res = await fetch(`/api/admin/unique-pieces/sales${path}`, {
      method,
      ...(!form && { headers: { 'Content-Type': 'application/json' } }),
      body: form ? body : JSON.stringify(body),
    })
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
    if (res.ok) return { ok: true, data: data as T }
    return { ok: false, error: data?.error ?? FAILED }
  } catch {
    return {
      ok: false,
      error: 'Could not reach the server. Reload the page to see what was saved.',
    }
  }
}

/** Saves a change, says so on the page and reloads what it shows. The error, or null. */
export type ChangeSale = (
  done: string,
  method: 'POST' | 'PATCH',
  body: Record<string, unknown> | FormData,
  path?: string,
) => Promise<string | null>
