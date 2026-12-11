import type { Metadata } from 'next'

import { ContactPage } from '@/components/contact'
import { publicPageMetadata } from '@/lib/seo/pageMetadata'

export const metadata: Metadata = publicPageMetadata({
  path: '/contact',
  title: 'Contact The Art Room',
  description:
    'Get in touch with The Art Room, an online gallery for contemporary art. Inquire about online exhibitions, artworks, or collaboration opportunities.',
})

const Contact = () => {
  return <ContactPage />
}

export default Contact
