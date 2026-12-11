import type { Metadata } from 'next'

import { LinkToken } from '@/components/newsletter/LinkToken'
import { ConfirmPage, ExpiredPage } from '@/components/newsletter/NewsletterPages'
import { isConfirmKey } from '@/lib/newsletter/confirmKey'
import { isLinkToken } from '@/lib/newsletter/linkToken'
import { linkHolder } from '@/lib/newsletter/subscribers'

export const metadata: Metadata = {
  title: 'Confirm your subscription',
  robots: { index: false, follow: false },
}

type PageProps = { searchParams: Promise<{ token?: string | string[]; key?: string | string[] }> }

export default async function Page({ searchParams }: PageProps) {
  const { token, key } = await searchParams
  const ours = isLinkToken(token) && isConfirmKey(token, key)
  const holder = ours ? await linkHolder(token) : null

  return (
    <>
      <LinkToken />
      {ours && holder && holder.state !== 'unsubscribed' ? (
        <ConfirmPage token={token} confirmKey={key} confirmed={holder.state === 'subscribed'} />
      ) : (
        <ExpiredPage page="confirm" />
      )}
    </>
  )
}
