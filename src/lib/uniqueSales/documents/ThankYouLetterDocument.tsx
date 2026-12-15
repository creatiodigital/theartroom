import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { ADMIN_EMAIL_TO } from '@/lib/emails/recipients'
import { SITE_URL } from '@/lib/siteUrl'

import { KEEP_PACKAGING } from '../insurer'
import { BRAND, longDate, Wordmark } from './brand'

/**
 * The gallery's thank-you letter to the buyer of an original (docs/unique-sales UQ20; PLAN.md ›
 * Thank-you letter): made by the server when the sale is paid, printed by the artist and put in the
 * parcel. The artist prints it, so it greets the buyer by first name only: never a surname or an
 * address. Words to be approved by the owner.
 */

export type ThankYouLetterData = {
  title: string
  artistName: string
  /** "Dear collector" without one. */
  buyerFirstName: string | null
  date: Date
}

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Lora',
    fontSize: 11,
    lineHeight: 1.7,
    color: BRAND.bodyText,
    backgroundColor: '#ffffff',
    paddingTop: 64,
    paddingBottom: 64,
    paddingHorizontal: 88,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  date: { fontFamily: 'Manrope', fontSize: 8.5, color: BRAND.muted },
  body: { marginTop: 72 },
  paragraph: { marginBottom: 14 },
  closing: { marginTop: 18 },
  signature: { marginTop: 4, color: BRAND.ink },
  site: { fontFamily: 'Manrope', fontSize: 8.5, color: BRAND.muted },
  note: {
    marginTop: 48,
    paddingTop: 12,
    borderTopWidth: 0.5,
    borderTopColor: BRAND.hairline,
    fontFamily: 'Manrope',
    fontSize: 8,
    lineHeight: 1.6,
    color: BRAND.muted,
  },
})

export function ThankYouLetterDocument(data: ThankYouLetterData) {
  const name = data.buyerFirstName?.trim() || 'collector'
  const piece = `“${data.title}”`
  return (
    <Document title="A letter from The Art Room" author="The Art Room">
      <Page size="A4" style={styles.page}>
        <View style={styles.head}>
          <Wordmark width={150} />
          <Text style={styles.date}>{longDate(data.date)}</Text>
        </View>
        <View style={styles.body}>
          <Text style={styles.paragraph}>Dear {name},</Text>
          <Text style={styles.paragraph}>
            Thank you for choosing {piece} by {data.artistName}. It comes to you from the artist’s
            own studio, packed by their hands, with its certificate of authenticity signed by them.
          </Text>
          <Text style={styles.paragraph}>
            A work of art comes alive with the people who live with it. We hope this one keeps you
            company for many years.
          </Text>
          <Text style={styles.paragraph}>
            Please keep the certificate with the work. If anything about it needs our attention,
            write to us at {ADMIN_EMAIL_TO}: we answer every message ourselves.
          </Text>
          <Text style={styles.closing}>With our warm thanks,</Text>
          <Text style={styles.signature}>The Art Room</Text>
          <Text style={styles.site}>{new URL(SITE_URL).host}</Text>
        </View>
        <Text style={styles.note}>{KEEP_PACKAGING}</Text>
      </Page>
    </Document>
  )
}
