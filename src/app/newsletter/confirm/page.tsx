import type { Metadata } from 'next'

import { LinkToken } from '@/components/newsletter/LinkToken'
import { ConfirmPage, ExpiredPage } from '@/components/newsletter/NewsletterPages'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import { linkHolder } from '@/lib/newsletter/subscribers'

export const metadata: Metadata = {
  title: 'Confirm your subscription',
  robots: { index: false, follow: false },
}

type PageProps = { searchParams: Promise<{ token?: string | string[] }> }

export default async function Page({ searchParams }: PageProps) {
  const { token } = await searchParams
  const holder = isLinkToken(token) ? await linkHolder(token) : null
  const works = isLinkToken(token) && holder && holder.state !== 'unsubscribed'

  return (
    <>
      <LinkToken />
      {works ? (
        <ConfirmPage token={token} confirmed={holder.state === 'subscribed'} />
      ) : (
        <ExpiredPage page="confirm" />
      )}
    </>
  )
}
