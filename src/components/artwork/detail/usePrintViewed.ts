import { useEffect, useRef } from 'react'

import { artworkToGa, CURRENCY, euros } from '@/lib/analytics/events'
import { track } from '@/lib/analytics/track'

import type { ArtworkCommerce } from './ArtworkDetailBody'

/**
 * GA4 view_item: a work shown with a print on offer, once per work, on the page or in the room's
 * details (where the offer arrives after a fetch). Works with no print for sale send nothing here.
 */
export function usePrintViewed({
  print,
  slug,
  title,
  artistName,
  surface,
}: {
  /** The print on sale, or null. */
  print: ArtworkCommerce | null
  slug: string
  title: string
  artistName: string
  surface: 'page' | 'room'
}) {
  const reportedSlug = useRef<string | null>(null)
  useEffect(() => {
    if (!print || reportedSlug.current === slug) return
    reportedSlug.current = slug
    track('view_item', {
      currency: CURRENCY,
      value: print.minPriceCents ? euros(print.minPriceCents) : undefined,
      surface,
      items: [
        artworkToGa({
          slug,
          title,
          artistName,
          editionType: print.editionType,
          priceCents: print.minPriceCents,
        }),
      ],
    })
  }, [print, slug, title, artistName, surface])
}
