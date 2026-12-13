import type { Metadata } from 'next'

import { OriginalsPage } from '@/components/originalsPage'
import { defaultPage } from '@/lib/cms/pageDefaults'
import prisma from '@/lib/prisma'
import { publicPageMetadata } from '@/lib/seo/pageMetadata'
import { getOriginalsOnSale } from '@/lib/uniqueSales/publicOriginals'

export const metadata: Metadata = publicPageMetadata({
  path: '/originals',
  title: 'Originals · The Art Room',
  description:
    'Original works by The Art Room artists, each one of a kind: paintings, drawings, photographs, sculptures and objects.',
})

// Per request, as /prints: an approval, a price or a sale shows at once.
export const dynamic = 'force-dynamic'

const Originals = async () => {
  const [originals, page] = await Promise.all([
    getOriginalsOnSale(),
    prisma.pageContent.findUnique({
      where: { slug: 'originals' },
      select: { title: true, content: true, bannerImageUrl: true },
    }),
  ])
  return (
    <OriginalsPage
      originals={originals}
      page={page ?? { ...defaultPage('originals'), bannerImageUrl: null }}
    />
  )
}

export default Originals
