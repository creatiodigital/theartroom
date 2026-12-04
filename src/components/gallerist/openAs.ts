/**
 * Open a studio page as one of her artists (docs/gallerists G1): start viewing as them (the
 * server decides whether she may), or, for her own account, stop viewing as an artist (an admin
 * viewing as her stays her), then load the page fresh so the whole app reads the new session.
 * Resolves false when the server refused.
 */
export async function openAs(artistId: string | null, href: string): Promise<boolean> {
  const res = artistId
    ? await fetch('/api/admin/impersonation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: artistId }),
      })
    : await fetch('/api/admin/impersonation?only=artist', { method: 'DELETE' })
  if (!res.ok) return false
  window.location.assign(href)
  return true
}

/** The studio and room addresses a gallerist opens for an exhibition. */
export const exhibitionLinks = (exhibition: { id: string; url: string }, handler: string) => ({
  settings: `/dashboard/exhibitions/${exhibition.id}/settings`,
  edit3d: `/exhibitions/${handler}/${exhibition.url}/edit`,
  preview: `/exhibitions/${handler}/${exhibition.url}/visit`,
  page: `/exhibitions/${handler}/${exhibition.url}`,
})
