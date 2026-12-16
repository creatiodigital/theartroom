import type { Metadata } from 'next'

import { LinkToken } from '@/components/newsletter/LinkToken'
import { ArtistAnswerForm } from '@/components/originalSale/ArtistAnswerForm'
import { ContentFrame } from '@/components/ui/ContentPage/ContentFrame'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { readAnswerPage } from '@/lib/uniqueSales/artistAnswer'

import styles from '@/components/originalSale/ArtistAnswerForm.module.scss'

/**
 * Opened from the artist's "is it still available?" email (docs/unique-sales UQ18). Opening it
 * answers nothing: the answer is sent from the page. The link's token leaves the address bar before
 * anything that measures visits reads it (as the newsletter's, N7), and no page it leads to is told
 * where it came from.
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Is it still available?',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

type PageProps = { searchParams: Promise<{ token?: string | string[] }> }

export default async function Page({ searchParams }: PageProps) {
  const { token } = await searchParams
  const read =
    typeof token === 'string' ? await readAnswerPage(token) : { state: 'unknown' as const }

  return (
    <>
      <LinkToken />
      {read.state === 'open' && typeof token === 'string' ? (
        <ContentFrame title={`Is “${read.title}” still available?`}>
          <div className={styles.text}>
            <p className={styles.line}>
              A buyer wants it. You receive <strong>{formatDisplayPrice(read.artistCents)}</strong>.
            </p>
            <p className={styles.line}>
              Please answer by <strong>{read.answerBy}</strong>.
            </p>
            <ArtistAnswerForm token={token} firstDay={read.firstDay} />
          </div>
        </ContentFrame>
      ) : read.state === 'closed' ? (
        <ContentFrame title={read.title}>
          <div className={styles.text}>
            <p className={styles.line}>{read.text}</p>
          </div>
        </ContentFrame>
      ) : (
        <ContentFrame title="This link isn’t right">
          <div className={styles.text}>
            <p className={styles.line}>
              Open it again from the email, or reply to the email and we’ll help.
            </p>
          </div>
        </ContentFrame>
      )}
    </>
  )
}
