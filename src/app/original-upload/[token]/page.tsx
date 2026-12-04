import type { Metadata } from 'next'

import { OriginalUploadPage } from '@/components/originals/OriginalUploadPage'
import { MAX_ARTWORK_UPLOAD_SIZE } from '@/lib/imageConfig'
import { findUploadLink } from '@/lib/originals/uploadLinks'
import prisma from '@/lib/prisma'
import { CONTACT_EMAIL } from '@/lib/socialLinks'

export const metadata: Metadata = {
  title: 'Upload your original',
  robots: { index: false, follow: false },
}

// Always the link's state as it is now.
export const dynamic = 'force-dynamic'

const firstName = (full: string) => full.split(/\s+/)[0] || full

/**
 * The page an artist's upload link opens, no login (docs/gallerists G5,
 * originals-upload-page.dc.html): the artwork, the message from whoever sent it, one file in.
 * A used, canceled, expired or unknown link: "This upload link doesn't work anymore".
 */
export default async function OriginalUpload({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const link = await findUploadLink(token)
  const artwork = link?.open
    ? await prisma.artwork.findUnique({
        where: { id: link.artworkId },
        select: {
          title: true,
          year: true,
          dimensions: true,
          user: { select: { name: true, lastName: true } },
        },
      })
    : null

  if (!link?.open || !artwork) {
    return (
      <OriginalUploadPage
        state="gone"
        askName={link ? firstName(link.createdByName) : null}
        contactEmail={CONTACT_EMAIL}
      />
    )
  }

  return (
    <OriginalUploadPage
      state="open"
      token={token}
      artistFirstName={artwork.user.name}
      artwork={{
        title: artwork.title || 'Untitled',
        line: [`${artwork.user.name} ${artwork.user.lastName}`.trim(), artwork.year, artwork.dimensions]
          .filter(Boolean)
          .join(' · '),
      }}
      fromName={firstName(link.createdByName)}
      message={link.message}
      sentAt={link.createdAt.toISOString()}
      expiresAt={link.expiresAt.toISOString()}
      maxBytes={MAX_ARTWORK_UPLOAD_SIZE}
      contactEmail={CONTACT_EMAIL}
    />
  )
}
