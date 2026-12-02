import type { UploadLinkSummary } from '@/lib/originals/uploadLinks'

/**
 * The browser's side of docs/gallerists G5: the admin's logged download, the artist's upload link.
 */

const errorOf = async (response: Response, fallback: string) => {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null
  return new Error(typeof body?.error === 'string' ? body.error : fallback)
}

/** Download original: the server logs it, then hands a 5-minute link that downloads the file. */
export async function downloadOriginal(artworkId: string, from?: 'order'): Promise<void> {
  const response = await fetch(`/api/artworks/${artworkId}/original`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'download', ...(from && { from }) }),
  })
  if (!response.ok) throw await errorOf(response, 'The download could not start.')
  const { url } = (await response.json()) as { url: string }
  window.location.assign(url)
}

export type { UploadLinkSummary }

export async function fetchUploadLink(artworkId: string): Promise<UploadLinkSummary | null> {
  const response = await fetch(`/api/artworks/${artworkId}/upload-link`, { cache: 'no-store' })
  if (!response.ok) return null
  return ((await response.json()) as { link: UploadLinkSummary | null }).link
}

export type MadeLink = { url: string; link: UploadLinkSummary | null; emailFailed: boolean }

/** A new link (or, with `token`, the one this page just made), emailed when `sentTo` is given. */
export async function makeUploadLink(
  artworkId: string,
  args: { sentTo?: string; message?: string; token?: string },
): Promise<MadeLink> {
  const response = await fetch(`/api/artworks/${artworkId}/upload-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!response.ok) throw await errorOf(response, 'The link could not be made.')
  return (await response.json()) as MadeLink
}

export async function cancelUploadLink(artworkId: string): Promise<void> {
  const response = await fetch(`/api/artworks/${artworkId}/upload-link`, { method: 'DELETE' })
  if (!response.ok) throw await errorOf(response, 'The link could not be canceled.')
}

/** The token at the end of a link's address. */
export const tokenOfLink = (url: string) => decodeURIComponent(url.split('/').pop() ?? '')
