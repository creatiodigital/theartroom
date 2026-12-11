/** "Dec 11, 2026", the gallery's day wherever the server runs. */
const DAY = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'Europe/Madrid',
})

export const newsletterDay = (date: Date) => DAY.format(date)
