import Link from 'next/link'

import { ArrowLink, ArrowLinkDivider, ArrowLinkRow } from '@/components/ui/ArrowLink'
import { Band } from '@/components/ui/Band'
import { BannerIntro } from '@/components/ui/BannerIntro'
import { PageIntro } from '@/components/ui/PageIntro'
import { PageLayout } from '@/components/ui/PageLayout'
import { TakeAPeek } from '@/components/ui/TakeAPeek'
import type { GallerySelectionCard } from '@/lib/queries/getGallerySelection'

import { PrintsSelection } from './PrintsSelection'
import styles from './prints.module.scss'
import type { PrintsPageContent } from './types'

interface PrintsPageProps {
  /** The gallery's selection, already ordered and already filtered to what a
   *  buyer can complete. Empty is a legitimate state, not an error. */
  selection: GallerySelectionCard[]
  pageContent: PrintsPageContent | null
}

/**
 * /prints (docs/public-redesign/prints.md): a selection, not the catalog, and the page says so
 * (the intro line, the count, the closing band). Data, admin selection and links as before.
 */
export const PrintsPage = ({ selection, pageContent }: PrintsPageProps) => {
  return (
    <PageLayout>
      <div className={styles.page}>
        <PageIntro
          title="Prints"
          subtitle="A selection of prints from our artists. Many more works are available as prints on each exhibition and artist page."
        />

        {/* The paragraphs are the page editor's (Admin › Content › Prints), as before. */}
        <BannerIntro
          imageUrl={pageContent?.bannerImageUrl ?? null}
          alt={pageContent?.title || 'Fine-art prints'}
          eyebrow="Fine-art prints"
          title="Two kinds of prints"
          content={pageContent?.content ?? null}
        >
          {/* What arrives at your door (docs/take-a-peek, P5): under the two kinds; its window has no
              button here (this is where Discover the prints leads). */}
          <TakeAPeek size="full" placement="prints" className={styles.peek} />
        </BannerIntro>

        {selection.length === 0 ? (
          /* A legitimate state — nothing selected yet, or everything selected has
             gone quiet. The page keeps its banner and copy and says so, rather
             than showing a blank grid that reads as broken. The toolbar goes with
             it: filters over nothing, and a cart that can hold nothing bought
             from this page. */
          <p className={styles.selectionEmpty}>
            New prints are being selected. In the meantime, every artist&rsquo;s available work is
            on <Link href="/artists">their own page</Link>.
          </p>
        ) : (
          <PrintsSelection selection={selection} />
        )}

        <Band
          heading="Many more works are available as prints"
          line="This page shows a selection. Almost every work in our exhibitions can be ordered as a print, from the exhibition or the artist’s page."
          action={
            <ArrowLinkRow>
              <ArrowLink href="/exhibitions">Browse exhibitions</ArrowLink>
              <ArrowLinkDivider />
              <ArrowLink href="/artists">Browse artists</ArrowLink>
            </ArrowLinkRow>
          }
        />
      </div>
    </PageLayout>
  )
}
