import type { Metadata } from 'next'

import { LinkToken } from '@/components/newsletter/LinkToken'
import { ExpiredPage, UnsubscribePage } from '@/components/newsletter/NewsletterPages'
import { issueSlugOf } from '@/lib/newsletter/api'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import { linkHolder } from '@/lib/newsletter/subscribers'

export const metadata: Metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
}

type PageProps = {
  searchParams: Promise<{ token?: string | string[]; issue?: string | string[] }>
}

export default async function Page({ searchParams }: PageProps) {
  const { token, issue } = await searchParams
  const holder = isLinkToken(token) ? await linkHolder(token) : null

  return (
    <>
      <LinkToken />
      {isLinkToken(token) && holder ? (
        <UnsubscribePage
          token={token}
          email={holder.email}
          issue={issueSlugOf(issue)}
          gone={holder.state === 'unsubscribed'}
        />
      ) : (
        <ExpiredPage page="unsubscribe" />
      )}
    </>
  )
}
