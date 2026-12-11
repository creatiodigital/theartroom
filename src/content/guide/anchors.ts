/**
 * A step's address in its article, for links from the editor's **?** and Help panel (GU3):
 * "Double-click a dashed wall" → #double-click-a-dashed-wall.
 */
export function stepAnchor(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
