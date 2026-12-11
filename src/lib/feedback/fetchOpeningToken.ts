/**
 * A public form's signed opening time (the server's bot check), asked for when the form opens:
 * visitor feedback and the newsletter. Null when it could not be had.
 */
export const fetchOpeningToken = async (): Promise<string | null> => {
  try {
    const res = await fetch('/api/feedback', { cache: 'no-store' })
    if (!res.ok) return null
    const data = (await res.json()) as { token?: unknown }
    return typeof data.token === 'string' ? data.token : null
  } catch {
    return null
  }
}
