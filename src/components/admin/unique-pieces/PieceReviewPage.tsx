'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

import { recountNavBadges } from '@/components/admin/shell/useNavBadges'
import { AdminBreadcrumb } from '@/components/admin/ui/AdminBreadcrumb'
import { AdminPageHeader } from '@/components/admin/ui/AdminPageHeader'
import { Callout } from '@/components/admin/ui/Callout'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { NoteModal } from '@/components/admin/ui/NoteModal'
import { Panel } from '@/components/admin/ui/Panel'
import { StatusPill } from '@/components/admin/ui/StatusPill'
import { StageNote } from '@/components/gallerist/StageNote'
import { Button } from '@/components/ui/Button'
import { OBJECT_MEDIA_ROLE_LABEL } from '@/lib/artwork/objectArtwork'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { formatCutPct } from '@/lib/galleristCut/cutMath'
import { APPROVE_ORIGINALS_REFUSED, PICKUP_ADDRESS_REFUSED } from '@/lib/gallerists/permissions'
import { shortDay } from '@/lib/gallerists/stageLine'
import type { PieceReview, Told } from '@/lib/uniqueSales/approvalView'
import { originalsSplit } from '@/lib/uniqueSales/originalsPricing'
import { REQUIRED_VIEWS, uniqueStatusOf } from '@/lib/uniqueSales/piece'
import { UNIQUE_PIECES_PATH } from '@/lib/uniqueSales/saleView'

import { PackingPanel } from './PackingPanel'
import { CommissionNotSet } from './ToApprove'

import styles from './UniquePieces.module.scss'

const photoLabel = (role: string | null) =>
  REQUIRED_VIEWS.find((view) => view.role === role)?.label ??
  (OBJECT_MEDIA_ROLE_LABEL as Record<string, string | undefined>)[role ?? ''] ??
  ''

const andList = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** "Ana Ferreira and Maria López got an email.", and whoever didn't, so the owner writes to them. */
const toldText = (told: Told[]) => {
  const names = (sent: boolean) => andList(told.filter((t) => t.sent === sent).map((t) => t.name))
  return [
    names(true) && `${names(true)} got an email.`,
    names(false) && `The email to ${names(false)} couldn’t be sent: please tell them yourself.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * One original, everything its artist or gallerist filled in, to approve it or send it back with a
 * note (docs/unique-sales UQ5). No board draws this page: built from the admin's own pieces.
 */
export function PieceReviewPage({
  piece,
  materials,
}: {
  piece: PieceReview
  materials: ReactNode
}) {
  const router = useRouter()
  const [deciding, setDeciding] = useState<'approve' | 'send-back' | null>(null)
  const [done, setDone] = useState<{ what: string; told: Told[] } | null>(null)
  // Not once decided, while the page reloads what it shows.
  const waiting = piece.review === 'submitted' && !done
  const missing = piece.steps.filter((step) => !step.done)
  const { priceCents, commissionPct, packingCheck } = piece
  const packingOpen = packingCheck?.needed === true && !packingCheck.approvedAt
  const split =
    priceCents !== null && commissionPct !== null ? originalsSplit(priceCents, commissionPct) : null

  const decide = async (what: string, body: Record<string, unknown>): Promise<string | null> => {
    try {
      const res = await fetch(`/api/admin/unique-pieces/${piece.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await res.json().catch(() => null)) as { error?: string; told?: Told[] } | null
      if (!res.ok) return data?.error ?? 'Something went wrong. Please try again.'
      setDeciding(null)
      setDone({ what, told: data?.told ?? [] })
      router.refresh()
      recountNavBadges()
      return null
    } catch {
      return 'Could not reach the server. Reload the page to see where the piece stands.'
    }
  }

  return (
    <div className={styles.page}>
      <AdminBreadcrumb
        items={[{ label: 'Unique pieces', href: UNIQUE_PIECES_PATH }, { label: piece.title }]}
      />
      <AdminPageHeader
        title={piece.title}
        description={`${piece.artist}${piece.gallerist ? ` · managed by ${piece.gallerist}` : ''}`}
        actions={
          <Button
            variant="secondary"
            font="dashboard"
            href={`/dashboard/artworks/${piece.id}/edit`}
            label="Open the artwork"
          />
        }
      />

      <div className={styles.statusRow}>
        <StatusPill {...uniqueStatusOf({ ...piece, enabled: true })} />
        <span className={styles.quiet}>
          {piece.review === 'approved'
            ? piece.approvedAt && `Approved ${shortDay(piece.approvedAt)}`
            : piece.submittedAt &&
              `Sent for approval${piece.submittedBy ? ` by ${piece.submittedBy}` : ''} · ${shortDay(piece.submittedAt)}`}
        </span>
      </div>

      {done && (
        <FeedbackBar
          tone={done.told.every(({ sent }) => sent) ? 'success' : 'error'}
          onDismiss={() => setDone(null)}
        >
          <strong>{done.what}</strong> {toldText(done.told)}
        </FeedbackBar>
      )}

      {piece.lastNote && piece.review !== 'approved' && (
        <StageNote
          title={`Last note, from ${piece.lastNote.byName}`}
          when={shortDay(piece.lastNote.at)}
          byName={piece.lastNote.byName}
          byRole="admin"
          note={piece.lastNote.note}
        />
      )}

      {waiting && missing.length > 0 && (
        <Callout tone="amber" title="It changed while it was waiting.">
          Still to do: {missing.map(({ label }) => label).join('; ')}.
        </Callout>
      )}
      {waiting && commissionPct === null && <CommissionNotSet />}

      <Panel
        title="Photos and video"
        subtitle="As they’ll show on its page. Press one to see it at full size."
      >
        <ul className={styles.photos}>
          {piece.imageUrl && <Photo url={piece.imageUrl} label="Artwork image" />}
          {piece.media.map((item) =>
            item.kind === 'video' ? (
              <li key={item.id} className={styles.photo}>
                <video src={item.url} controls playsInline preload="metadata" />
                <span>{photoLabel(item.role) || 'Video'}</span>
              </li>
            ) : (
              <Photo key={item.id} url={item.url} label={photoLabel(item.role) || 'Photo'} />
            ),
          )}
        </ul>
      </Panel>

      <Panel title="Price">
        <Facts
          facts={[
            ['Buyers pay', priceCents !== null && formatDisplayPrice(priceCents)],
            [
              'Gallery commission',
              commissionPct !== null &&
                `${formatCutPct(commissionPct)}, ${
                  piece.commissionSource === 'piece' ? 'this piece only' : 'the general rate'
                }${split ? ` · ${formatDisplayPrice(split.commissionCents)}` : ''}`,
            ],
            ['The artist earns', split && formatDisplayPrice(split.artistCents)],
            [
              'How it sells',
              priceCents !== null &&
                (piece.uninsured
                  ? 'Inquire to buy, with no price shown: our insurer doesn’t cover shipments from where it is.'
                  : priceCents <= piece.buyNowCapCents
                    ? `Buy original, with its price shown: it’s within the ${formatDisplayPrice(piece.buyNowCapCents)} cap.`
                    : `Inquire to buy, with no price shown: it’s over the ${formatDisplayPrice(piece.buyNowCapCents)} cap.`),
            ],
          ]}
        />
        {piece.canDecide && waiting && (
          <p className={styles.quiet}>
            For another commission on this piece, open the artwork and set it before you approve.
          </p>
        )}
      </Panel>

      <Panel title="The piece">
        <Facts
          facts={[
            ['Materials', materials && <div className={styles.materials}>{materials}</div>],
            ['Size, H × W × D', piece.size],
            ['Weight', piece.weightKg !== null && `${piece.weightKg} kg`],
            ['Packing type', piece.packing],
          ]}
        />
      </Panel>

      <Panel title="Display and care">
        <Facts facts={piece.care.map(({ title, text }) => [title, text])} />
      </Panel>

      {packingCheck && <PackingPanel piece={piece} check={packingCheck} />}

      <Panel title="Condition" subtitle="Also the condition report for the insurer.">
        <Facts
          facts={[
            ['Marks or flaws', piece.condition],
            ['Condition note', piece.conditionNote],
          ]}
        />
      </Panel>

      <Panel title="Ships from">
        {piece.shipsFrom === undefined ? (
          <p className={styles.quiet}>{PICKUP_ADDRESS_REFUSED}</p>
        ) : (
          <Facts
            facts={[
              [
                piece.shipsFromOther
                  ? 'An address for this piece only'
                  : 'The artist’s pickup address',
                piece.shipsFrom,
              ],
              [
                'Insurance',
                piece.cover === 'abroad' &&
                  'Covered for shipments abroad only. Buyers in the same country inquire to buy.',
                'optional',
              ],
            ]}
          />
        )}
      </Panel>

      {waiting && (
        <Panel title="Your decision">
          {piece.canDecide ? (
            <>
              <p className={styles.line}>
                Approving puts the original on sale. From then on only The Art Room can change its
                price or take it off sale. Sending it back asks for a change, with your note.
              </p>
              {packingOpen && (
                <p className={styles.line}>
                  It can be approved once Secursus’s approval of its packing is added, above.
                </p>
              )}
              <div className={styles.actions}>
                <Button
                  variant="primary"
                  font="dashboard"
                  disabled={missing.length > 0 || split === null || packingOpen}
                  label="Approve…"
                  onClick={() => setDeciding('approve')}
                />
                <Button
                  variant="secondary"
                  font="dashboard"
                  label="Send back…"
                  onClick={() => setDeciding('send-back')}
                />
              </div>
            </>
          ) : (
            <p className={styles.quiet}>{APPROVE_ORIGINALS_REFUSED}</p>
          )}
        </Panel>
      )}

      {deciding === 'approve' && priceCents !== null && split && (
        <NoteModal
          title={`Approve “${piece.title}” for sale?`}
          message={
            <p className={styles.line}>
              Buyers pay {formatDisplayPrice(priceCents)} · {piece.artist} earns{' '}
              {formatDisplayPrice(split.artistCents)}. It goes on sale now, and {emailed(piece)} an
              email.
            </p>
          }
          confirmLabel="Approve"
          onConfirm={() =>
            decide('Approved and on sale.', { decision: 'approve', seen: piece.seen })
          }
          onClose={() => setDeciding(null)}
        />
      )}
      {deciding === 'send-back' && (
        <NoteModal
          title={`Send back “${piece.title}”`}
          message={
            <p className={styles.line}>
              {emailed(piece)} your note by email, and it shows in the artwork’s Sell as unique
              piece section.
            </p>
          }
          noteLabel="What should change? (required)"
          required
          confirmLabel="Send back"
          onConfirm={(note) => decide('Sent back.', { decision: 'send-back', note })}
          onClose={() => setDeciding(null)}
        />
      )}
    </div>
  )
}

/** "Ana Ferreira gets", "Ana Ferreira and Maria López get". */
const emailed = ({ artist, gallerist }: PieceReview) =>
  gallerist ? `${artist} and ${gallerist} get` : `${artist} gets`

function Photo({ url, label }: { url: string; label: string }) {
  return (
    <li className={styles.photo}>
      <a href={url} target="_blank" rel="noreferrer">
        <img src={url} alt={label} loading="lazy" />
      </a>
      <span aria-hidden>{label}</span>
    </li>
  )
}

type Fact = [label: string, value: ReactNode, optional?: 'optional']

/** Label and value, side by side; what's missing says so, unless it was optional. */
function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className={styles.facts}>
      {facts
        .filter(([, value, optional]) => value || !optional)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || <span className={styles.missing}>Missing</span>}</dd>
          </div>
        ))}
    </dl>
  )
}
