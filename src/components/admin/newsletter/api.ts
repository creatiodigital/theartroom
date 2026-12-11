/** The admin newsletter pages' calls: the answer's JSON, or an Error with words to show. */
export async function call<T>(
  path: string,
  method: 'POST' | 'PUT' | 'DELETE' | 'GET',
  body?: object,
): Promise<T> {
  const failed = 'Something went wrong. Please try again.'
  const res = await fetch(`/api/admin/newsletter/${path}`, {
    method,
    cache: 'no-store',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  }).catch(() => null)
  const data: unknown = await res?.json().catch(() => null)
  if (res?.ok) return data as T
  const words =
    data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : failed
  throw new Error(words)
}

export const wordsOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'
