/** How the Pricing page's cards read and write their percents and dates. */

/** 25 → "25%", 27.5 → "27.5%", 28.57… → "28.6%". */
export const pctLabel = (pct: number) => `${Number(pct.toFixed(1))}%`

/** "18 Nov 2026", as the admin's other dates. */
export const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** What the admin typed, as a percent: "30", "27.5" or "27,5". NaN when it isn't a number. */
export const parsePct = (text: string) =>
  text.trim() === '' ? NaN : Number(text.trim().replace(',', '.'))

export const INVALID_PCT = 'Enter a number from 0 to 100, with one decimal at most.'
