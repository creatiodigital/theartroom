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

/** Only what's true today (docs/unique-sales UQ6): buying online arrives in phase 5. */
const ORIGINALS = [
  'Every original here is the only one of its kind: a painting, drawing, photograph, sculpture or object, made by the artist and shipped from the artist to you. You can’t see it in person, so we show each piece with its photos, its measurements drawn to scale, its condition and how to display it.',
  '<strong>Inquire to buy.</strong> Write to us about a piece. We check with the artist and agree on the price, the shipping and every detail with you personally. Then you pay, by bank transfer or a secure payment link. An inquiry is a question, not a purchase or a reservation.',
  '<strong>An online gallery.</strong> The Art Room has no physical space. Each original is packed by the artist with its certificate of authenticity, and shipped insured to your door, in the countries we deliver to.',
]
  .map((paragraph) => `<p>${paragraph}</p>`)
  .join('')

const CONTENT: Record<string, string> = { originals: ORIGINALS }

export const defaultPage = (slug: string): { slug: string; title: string; content: string } => ({
  slug,
  title: TITLES[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1),
  content: CONTENT[slug] ?? '<p>Content coming soon...</p>',
})
