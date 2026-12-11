import { redirect } from 'next/navigation'

import { auth } from '@/auth'
import { ExhibitionEditPage } from '@/components/exhibitions/edit'
import { editorHelp } from '@/content/guide/help'
import { sessionRole } from '@/lib/gallerists/permissions'

interface ExhibitionEditProps {
  params: Promise<{ artistSlug: string; exhibitionSlug: string }>
  searchParams: Promise<{ wallId?: string; artworkId?: string }>
}

const ExhibitionEdit = async ({ params, searchParams }: ExhibitionEditProps) => {
  // Server-side auth gate (defense-in-depth alongside src/proxy.ts). Ownership
  // itself is enforced by the mutation APIs and the client shell; this just
  // ensures no unauthenticated visitor ever renders the authoring surface.
  const session = await auth()
  if (!session?.user) {
    redirect('/dashboard/login')
  }

  const { artistSlug, exhibitionSlug } = await params
  const { wallId, artworkId } = await searchParams
  return (
    <ExhibitionEditPage
      artistSlug={artistSlug}
      exhibitionSlug={exhibitionSlug}
      initialWallId={wallId}
      initialArtworkId={artworkId}
      // docs/artist-guide GU3: the editor's Help links to this person's guide.
      help={editorHelp(sessionRole(session) === 'gallerist' ? 'gallerist' : 'artist')}
    />
  )
}

export default ExhibitionEdit
