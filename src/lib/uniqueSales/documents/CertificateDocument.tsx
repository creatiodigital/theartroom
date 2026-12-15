import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { SITE_URL } from '@/lib/siteUrl'
import { formatObjectSize } from '@/lib/units/format'

import { BRAND, longDate, Wordmark } from './brand'

/**
 * The certificate of authenticity of an original (docs/unique-sales UQ20; PLAN.md › Certificate of
 * authenticity): made by the server when the sale is paid, printed and signed by hand by the artist,
 * and put in the parcel. The piece as it was sold, the sale's reference and date: no price, no buyer.
 */

export type CertificateData = {
  title: string
  artistName: string
  year: string | null
  medium: string | null
  heightCm: number | null
  widthCm: number | null
  depthCm: number | null
  /** UP-0042 */
  ref: string
  soldOn: Date
  /** The artwork's image, JPEG or PNG; none, and the page goes without. */
  image: Buffer | null
}

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Manrope',
    fontSize: 9,
    color: BRAND.bodyText,
    backgroundColor: '#ffffff',
    paddingTop: 56,
    paddingBottom: 56,
    paddingHorizontal: 72,
    alignItems: 'center',
  },
  eyebrow: {
    marginTop: 28,
    fontSize: 8,
    letterSpacing: 2.4,
    color: BRAND.muted,
  },
  rule: { width: 48, height: 0.75, backgroundColor: BRAND.ink, marginTop: 14, marginBottom: 28 },
  imageBox: {
    width: 300,
    height: 230,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  image: { maxWidth: 300, maxHeight: 230, objectFit: 'contain' },
  artist: { fontFamily: 'Lora', fontSize: 20, color: BRAND.ink, textAlign: 'center' },
  title: {
    fontFamily: 'Lora',
    fontSize: 13,
    color: BRAND.ink,
    textAlign: 'center',
    marginTop: 6,
  },
  facts: { marginTop: 26, width: 340 },
  fact: {
    flexDirection: 'row',
    borderTopWidth: 0.5,
    borderTopColor: BRAND.hairline,
    paddingVertical: 7,
  },
  factLabel: { width: 90, fontSize: 7.5, letterSpacing: 1.2, color: BRAND.muted },
  factValue: { flex: 1, fontSize: 9.5, color: BRAND.ink },
  statement: {
    marginTop: 26,
    width: 340,
    fontFamily: 'Lora',
    fontSize: 10.5,
    lineHeight: 1.6,
    textAlign: 'center',
    color: BRAND.bodyText,
  },
  signatures: { flexDirection: 'row', width: 340, marginTop: 44, gap: 28 },
  signature: { flex: 1 },
  signatureLine: { borderTopWidth: 0.75, borderTopColor: BRAND.ink, paddingTop: 6 },
  signatureLabel: { fontSize: 7.5, letterSpacing: 1.2, color: BRAND.muted },
  footer: {
    position: 'absolute',
    bottom: 36,
    left: 72,
    right: 72,
    textAlign: 'center',
    fontSize: 7.5,
    letterSpacing: 1.2,
    color: BRAND.muted,
  },
})

/** "64 × 38 × 31 cm (25.2 × 15.0 × 12.2 in)", height first. */
function size({ heightCm, widthCm, depthCm }: CertificateData): string | null {
  const cm = formatObjectSize({ heightCm, widthCm, depthCm }, 'cm')
  const inches = formatObjectSize({ heightCm, widthCm, depthCm }, 'in')
  return cm && inches ? `${cm} (${inches})` : null
}

export function CertificateDocument(data: CertificateData) {
  const facts = [
    ['MATERIALS', data.medium],
    ['SIZE', size(data)],
    ['EDITION', 'Unique work'],
    ['SALE', `${data.ref}, ${longDate(data.soldOn)}`],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]))

  return (
    <Document title={`Certificate of authenticity, ${data.ref}`} author="The Art Room">
      <Page size="A4" style={styles.page}>
        <Wordmark width={190} />
        <Text style={styles.eyebrow}>CERTIFICATE OF AUTHENTICITY</Text>
        <View style={styles.rule} />
        {data.image && (
          <View style={styles.imageBox}>
            <Image src={data.image} style={styles.image} />
          </View>
        )}
        <Text style={styles.artist}>{data.artistName}</Text>
        {/* The title is italic only when the year follows it (the gallery's convention). */}
        <Text style={styles.title}>
          {data.year ? (
            <>
              <Text style={{ fontStyle: 'italic' }}>{data.title}</Text>, {data.year}
            </>
          ) : (
            data.title
          )}
        </Text>
        <View style={styles.facts}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.fact}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{value}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.statement}>
          This certifies that the work described here is an original and unique work by{' '}
          {data.artistName}.
        </Text>
        <View style={styles.signatures}>
          <View style={styles.signature}>
            <View style={styles.signatureLine}>
              <Text style={styles.signatureLabel}>SIGNATURE OF THE ARTIST</Text>
            </View>
          </View>
          <View style={styles.signature}>
            <View style={styles.signatureLine}>
              <Text style={styles.signatureLabel}>PLACE AND DATE</Text>
            </View>
          </View>
        </View>
        <Text style={styles.footer} fixed>
          THE ART ROOM · {new URL(SITE_URL).host.toUpperCase()}
        </Text>
      </Page>
    </Document>
  )
}
