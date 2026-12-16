import Link from 'next/link'

import { ArrowLink } from '@/components/ui/ArrowLink'
import { BannerIntro } from '@/components/ui/BannerIntro'
import { PageIntro } from '@/components/ui/PageIntro'
import { PageLayout } from '@/components/ui/PageLayout'
import type { OriginalCard } from '@/lib/uniqueSales/publicOriginal'

import { ORIGINALS_SUBTITLE } from './copy'
import { OriginalsList } from './OriginalsList'
import styles from './originalsPage.module.scss'

type OriginalsPageProps = {
  /** Approved pieces only, already in order (`STATUS_ORDER`). */
  originals: OriginalCard[]
  /** Its banner and text (Admin › Content › Originals). */
  page: { title: string; content: string; bannerImageUrl: string | null }
}

/**
 * /originals (docs/unique-sales UQ6, designs/2026-12/CollectOriginals.dc.html), built as Prints: the
 * banner and the description, then the originals with their filters.
 */
export const OriginalsPage = ({ originals, page }: OriginalsPageProps) => (
  <PageLayout>
    <div className={styles.page}>
      <PageIntro title="Originals" subtitle={ORIGINALS_SUBTITLE} />
      <BannerIntro
        imageUrl={page.bannerImageUrl}
        alt={page.title || 'Original works'}
        eyebrow="Original works"
        title="One piece, one owner"
        content={page.content}
      >
        <div className={styles.howToBuy}>
          <ArrowLink href="/how-to-buy">How buying an original works</ArrowLink>
        </div>
      </BannerIntro>

      {originals.length === 0 ? (
        <p className={styles.none}>
          There are no originals for sale right now. In the meantime, every artist&rsquo;s work is
          on <Link href="/artists">their own page</Link>.
        </p>
      ) : (
        <OriginalsList originals={originals} />
      )}
    </div>
  </PageLayout>
)
