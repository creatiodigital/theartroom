'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { recountNavBadges } from '@/components/admin/shell/useNavBadges'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { EmptyState } from '@/components/admin/ui/EmptyState'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { ListPanel } from '@/components/admin/ui/ListPanel'
import { StageTabs } from '@/components/admin/ui/StageTabs'
import { Button } from '@/components/ui/Button'
import { shortDay } from '@/lib/gallerists/stageLine'
import type { InquiryRow } from '@/lib/inquiry/inquiries'
import { salePath, UNIQUE_PIECES_PATH } from '@/lib/uniqueSales/saleView'

import styles from './AdminInquiries.module.scss'

type Tab = 'to-answer' | 'handled'

/**
 * Admin › Sales › Inquiries (docs/unique-sales UQ10): who asked, about what and when, the ones to
 * answer first. The gallery answers by email; a sale of an original starts from its inquiry. No board
 * draws this page: it's made of the admin's own list. The super admin deletes one for good when who
 * sent it asks us to (owner, 2026-12-15).
 */
export function AdminInquiries({
  inquiries,
  canStart,
  canDelete,
}: {
  inquiries: InquiryRow[]
  canStart: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('to-answer')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<InquiryRow | null>(null)
  const of = (one: Tab) =>
    inquiries.filter(({ handledAt }) => (handledAt === null) === (one === 'to-answer'))
  const shown = of(tab)

  const tick = async (id: string, handled: boolean) => {
    setBusy(id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/inquiries/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handled }),
      })
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) setError(data?.error ?? 'Something went wrong. Please try again.')
    } catch {
      setError('Could not reach the server. Please try again.')
    }
    setBusy(null)
    router.refresh()
    recountNavBadges()
  }

  const remove = async (inquiry: InquiryRow) => {
    setBusy(inquiry.id)
    setError(null)
    try {
      const res = await fetch(`/api/admin/inquiries/${inquiry.id}`, { method: 'DELETE' })
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) setError(data?.error ?? 'Something went wrong. Please try again.')
    } catch {
      setError('Could not reach the server. Please try again.')
    }
    setBusy(null)
    setDeleting(null)
    router.refresh()
    recountNavBadges()
  }

  return (
    <div className={styles.page}>
      <AdminPageHeader
        eyebrow="Sales"
        title="Inquiries"
        description="What buyers ask from an artwork’s page. You also get each one by email: answer it there."
      />
      {error && (
        <FeedbackBar tone="error" onDismiss={() => setError(null)}>
          {error}
        </FeedbackBar>
      )}
      <StageTabs
        label="Inquiries"
        groups={[
          {
            label: 'Inquiries',
            tabs: [
              {
                id: 'to-answer',
                label: 'To answer',
                count: of('to-answer').length,
                countTone: 'red',
              },
              { id: 'handled', label: 'Handled', count: of('handled').length },
            ],
          },
        ]}
        selected={tab}
        onSelect={(id) => setTab(id as Tab)}
      />
      <ListPanel label={tab === 'to-answer' ? 'To answer' : 'Handled'}>
        {shown.length === 0 ? (
          <EmptyState
            title={tab === 'to-answer' ? 'Nothing to answer' : 'Nothing handled yet'}
            text="When someone asks about an artwork from its page, it appears here."
          />
        ) : (
          <ul className={styles.list}>
            {shown.map((inquiry) => (
              <li key={inquiry.id} className={styles.inquiry}>
                <div className={styles.text}>
                  <span className={styles.who}>
                    <strong>{inquiry.name}</strong>
                    <span className={styles.quiet}>{shortDay(inquiry.createdAt)}</span>
                  </span>
                  <span>
                    <a href={`mailto:${inquiry.email}`}>{inquiry.email}</a>
                    {inquiry.phone && ` · ${inquiry.phone}`}
                  </span>
                  <span className={styles.quiet}>
                    {inquiry.artwork
                      ? `About ${inquiry.artwork.title}, ${inquiry.artwork.artist}`
                      : 'About an artwork that isn’t there any more'}
                    {inquiry.about && ` · ${inquiry.about}`}
                  </span>
                  {inquiry.delivery && (
                    <span>
                      {inquiry.delivery.place}
                      {inquiry.delivery.more && (
                        <span className={styles.quiet}> · {inquiry.delivery.more}</span>
                      )}
                    </span>
                  )}
                  {inquiry.route && (
                    <span className={inquiry.route.covered ? styles.quiet : styles.notCovered}>
                      {inquiry.route.text}
                    </span>
                  )}
                  {inquiry.message && <p className={styles.message}>{inquiry.message}</p>}
                </div>
                <div className={styles.actions}>
                  {inquiry.sale ? (
                    <Link href={salePath(inquiry.sale.id)}>{inquiry.sale.ref}</Link>
                  ) : (
                    canStart &&
                    inquiry.canStart && (
                      <Button
                        variant="primary"
                        font="dashboard"
                        href={`${UNIQUE_PIECES_PATH}/sales/new?inquiry=${inquiry.id}`}
                      >
                        Start a sale<span className="sr-only"> with {inquiry.name}</span>
                      </Button>
                    )
                  )}
                  <Button
                    variant="secondary"
                    font="dashboard"
                    disabled={busy === inquiry.id}
                    onClick={() => void tick(inquiry.id, inquiry.handledAt === null)}
                  >
                    {inquiry.handledAt === null ? 'Mark as handled' : 'Not handled yet'}
                    <span className="sr-only">, {inquiry.name}</span>
                  </Button>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      font="dashboard"
                      disabled={busy === inquiry.id}
                      onClick={() => setDeleting(inquiry)}
                    >
                      Delete<span className="sr-only"> the inquiry from {inquiry.name}</span>
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ListPanel>
      {deleting && (
        <AdminConfirmModal
          title="Delete this inquiry?"
          message={
            <>
              <p>
                What {deleting.name} sent goes for good: their name, email, phone and message. Do it
                when they ask us to forget them. The audit log keeps only that an inquiry was
                deleted.
              </p>
              {deleting.sale && <p>The sale {deleting.sale.ref} keeps its own record.</p>}
            </>
          }
          confirmLabel="Delete"
          busyLabel="Deleting…"
          destructive
          focusCancel
          busy={busy === deleting.id}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
