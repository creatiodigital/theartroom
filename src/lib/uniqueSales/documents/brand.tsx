import { readFileSync } from 'node:fs'
import path from 'node:path'

import { Font, Path, Svg } from '@react-pdf/renderer'

/**
 * What the certificate and the thank-you letter share (docs/unique-sales UQ20): the gallery's type
 * (Lora and Manrope, as the invoices) and its colors, and the wordmark drawn from the real SVG
 * (`src/icons/logo.svg`), sharp at any print size. Server only.
 */

export const BRAND = {
  red: '#bd1622',
  ink: '#111111',
  bodyText: '#333333',
  muted: '#595959',
  hairline: '#e6e3dc',
} as const

const fontDir = path.join(process.cwd(), 'public', 'fonts')

// The invoices register the same two families; once is enough.
if (!Font.getRegisteredFontFamilies().includes('Lora')) {
  Font.register({
    family: 'Lora',
    fonts: [
      { src: path.join(fontDir, 'lora-regular.ttf'), fontWeight: 'normal', fontStyle: 'normal' },
      { src: path.join(fontDir, 'lora-bold.ttf'), fontWeight: 'bold', fontStyle: 'normal' },
      { src: path.join(fontDir, 'lora-italic.ttf'), fontWeight: 'normal', fontStyle: 'italic' },
    ],
  })
}
if (!Font.getRegisteredFontFamilies().includes('Manrope')) {
  Font.register({
    family: 'Manrope',
    fonts: [
      { src: path.join(fontDir, 'manrope-regular.ttf'), fontWeight: 'normal' },
      { src: path.join(fontDir, 'manrope-bold.ttf'), fontWeight: 'bold' },
    ],
  })
}
let logo: { viewBox: string; paths: string[] } | null = null

/** The wordmark's outlines, read once from the site's own file. */
function readLogo() {
  if (!logo) {
    const svg = readFileSync(path.join(process.cwd(), 'src', 'icons', 'logo.svg'), 'utf8')
    const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1]
    const paths = [...svg.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1])
    if (!viewBox || paths.length === 0) throw new Error('The logo has no outlines to draw.')
    logo = { viewBox, paths }
  }
  return logo
}

export function Wordmark({ width }: { width: number }) {
  const { viewBox, paths } = readLogo()
  const [, , w, h] = viewBox.split(/\s+/).map(Number)
  return (
    <Svg viewBox={viewBox} width={width} height={(width * h) / w}>
      {paths.map((d, i) => (
        <Path key={i} d={d} fill={BRAND.red} />
      ))}
    </Svg>
  )
}

/** "December 15, 2026", in the gallery's time. */
export const longDate = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
