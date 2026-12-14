/**
 * What a page of the site says before anyone edits it in Admin › Content. The row is created with
 * this the first time it's opened, so the editor starts from the text visitors read.
 */

const TITLES: Record<string, string> = {
  about: 'About Us',
  terms: 'Terms and Conditions',
  privacy: 'Privacy Policy',
  accessibility: 'Accessibility Policy',
  'sale-terms': 'Online Terms of Sale',
}

/**
 * Both ways to buy an original (owner, 2026-12-14). BUY NOW IS BUILT IN PHASE 5 (docs/unique-sales):
 * this text must not reach visitors before the button does. No amount here: the cap is a setting.
 */
const ORIGINALS = [
  'Each original is a unique work made by the artist: a painting, drawing, photograph, sculpture or object. Every piece is presented with detailed photographs, measurements drawn to scale, a description of its condition, and guidance on display and care.',
  '<strong>Buy now.</strong> Works shown with a price can be purchased online. Payment is authorized at checkout and taken only once we have confirmed the work with the artist, within 2 business days. If the work is unavailable, the authorization is released.',
  '<strong>Inquire to buy.</strong> Higher-value works are sold by inquiry. We confirm availability with the artist, then agree on the price, shipping and delivery with you directly. Payment is by bank transfer or secure payment link. An inquiry is not a purchase or a reservation.',
  '<strong>An online gallery.</strong> The Art Room has no physical space, and works are not available for viewing in person. Each original is packed by the artist, accompanied by its certificate of authenticity, and shipped insured to the countries we deliver to.',
]
  .map((paragraph) => `<p>${paragraph}</p>`)
  .join('')

const CONTENT: Record<string, string> = { originals: ORIGINALS }

export const defaultPage = (slug: string): { slug: string; title: string; content: string } => ({
  slug,
  title: TITLES[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1),
  content: CONTENT[slug] ?? '<p>Content coming soon...</p>',
})
