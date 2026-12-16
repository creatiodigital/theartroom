'use client'

import { useState, type ReactNode } from 'react'
import c from 'classnames'

import detail from '@/components/admin/orders/detail/OrderDetail.module.scss'
import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { Button } from '@/components/ui/Button'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { madridDate } from '@/lib/galleristCut/statementsView'
import { ORIGINAL_SALES_REFUSED } from '@/lib/gallerists/permissions'
import { shortDay } from '@/lib/gallerists/stageLine'
import { STATUS_LABELS, type SaleStatus } from '@/lib/uniqueSales/sale'
import type { SaleView } from '@/lib/uniqueSales/saleView'

import { Field } from './Field'
import type { ChangeSale } from './saleApi'

const MOVES: Partial<Record<SaleStatus, string>> = {
  paid: 'Mark as paid…',
  released: 'Release…',
  packing: 'Start packing…',
  ready_for_pickup: 'Ready for pickup…',
  shipped: 'Mark as shipped…',
  delivered: 'Mark as delivered…',
}

/** "11:00", in the gallery's time. */
const hour = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

/** What happens now, in one line. */
function sentence(sale: SaleView): ReactNode {
  const { facts, payment, buyer } = sale
  const missing = sale.moves.find(({ to, why }) => to !== 'released' && why)?.why
  const ends = payment.offerValidUntil
    ? ` Not paid by ${shortDay(payment.offerValidUntil)}, it’s released.`
    : ''
  const ask = sale.artistAsk
  switch (sale.phase) {
    case 'awaiting_artist':
      return `We asked ${sale.artist} whether it’s still available${
        ask.answerBy ? `, by ${shortDay(ask.answerBy)} at ${hour(ask.answerBy)}` : ''
      }. ${
        ask.remindedAt ? 'They were reminded.' : 'They get one reminder after 24 hours.'
      } If they say yes, send the offer to ${buyer.name}; without an answer, it’s released and the piece is Unavailable.`
    case 'awaiting_payment':
      return (
        missing ??
        (payment.linkUrl
          ? `Waiting for ${buyer.name} to pay by link. It’s marked as paid by itself.${ends}`
          : `Send ${buyer.name} how to pay. A bank transfer is marked as paid by hand when it arrives.${ends}`)
      )
    case 'paid':
      return sale.packing
        ? `The piece is sold. ${sale.artist} packs it${
            ask.pickupDate ? ` for ${shortDay(ask.pickupDate)}` : ''
          }, with the checklist and the photos, on their sale page.`
        : 'The piece is sold. It’s handed over as agreed.'
    case 'packing':
      return (
        missing ??
        (sale.packing?.packedAt
          ? 'Packed: look at its photos, then mark it Ready for pickup.'
          : 'Packed and insured: it’s ready for its pickup.')
      )
    case 'ready_for_pickup':
      return (
        missing ??
        (facts.deliveryMethod === 'courier' || facts.deliveryMethod === 'artist_ships'
          ? 'Mark it as shipped when the courier has it.'
          : 'Mark it as delivered when it’s handed over.')
      )
    case 'shipped':
      return 'Mark it as delivered when it arrives: the buyer’s 14 days to return it start then.'
    case 'return_window':
      return `The buyer can return it until ${facts.returnsUntil ? shortDay(facts.returnsUntil) : ''}. Then the artist can be paid.`
    case 'artist_to_pay':
      return facts.artistInvoiceAt
        ? 'The artist can be paid.'
        : 'Ask the artist for their invoice and upload it. Then they can be paid.'
    case 'artist_paid':
      return 'Done: the artist is paid.'
    case 'released':
      return ask.answer === 'not_available'
        ? `${sale.artist} said it’s not available. The piece is Unavailable until they set it back.`
        : ask.answer === 'no_answer'
          ? `${sale.artist} didn’t answer in time. The piece is Unavailable until they set it back.`
          : 'This offer ended. The piece is available again.'
    default:
      return ''
  }
}

/** The way on from here, each move asked for first. */
export function NextStep({ sale, change }: { sale: SaleView; change: ChangeSale }) {
  const [moving, setMoving] = useState<SaleStatus | null>(null)
  const [asking, setAsking] = useState(false)
  const asked = sale.status === 'awaiting_artist'
  // The artist is paid from their own panel, with how.
  const moves = sale.moves.filter(({ to }) => MOVES[to])

  return (
    <div className={detail.nextStep}>
      <div className={detail.nextStepHead}>
        <div className={detail.nextStepText}>
          <span className={detail.eyebrow}>Next step</span>
          <p className={detail.nextStepSentence}>{sentence(sale)}</p>
          {!sale.canManage && <p className={detail.panelText}>{ORIGINAL_SALES_REFUSED}</p>}
        </div>
        {sale.canManage && (moves.length > 0 || asked) && (
          <div className={detail.ctaRow}>
            {asked && (
              <Button
                variant="bare"
                font="dashboard"
                className={c(detail.btn, detail.btnOutline)}
                label="Ask again…"
                onClick={() => setAsking(true)}
              />
            )}
            {moves.map(({ to, why }) => (
              <Button
                key={to}
                variant="bare"
                font="dashboard"
                className={c(detail.btn, to === 'released' ? detail.btnOutline : detail.btnPrimary)}
                disabled={why !== null}
                label={MOVES[to]}
                onClick={() => setMoving(to)}
              />
            ))}
          </div>
        )}
      </div>
      {moving && (
        <MoveModal sale={sale} to={moving} change={change} onClose={() => setMoving(null)} />
      )}
      {asking && <AskAgainModal sale={sale} change={change} onClose={() => setAsking(false)} />}
    </div>
  )
}

/** A new email to the artist, with new links and 48 hours again: the earlier links stop working. */
function AskAgainModal({
  sale,
  change,
  onClose,
}: {
  sale: SaleView
  change: ChangeSale
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    const failed = await change(`${sale.ref}: ${sale.artist} asked again.`, 'POST', {
      action: 'ask-artist',
    })
    setBusy(false)
    if (failed) setError(failed)
    else onClose()
  }

  return (
    <AdminConfirmModal
      icon={null}
      title={`Ask ${sale.artist} again?`}
      message={
        <>
          <p className={detail.nextStepSentence}>
            They get a new email with 48 hours to answer, and one reminder. The links in the earlier
            emails stop working.
          </p>
          {error && (
            <p className={detail.panelText} role="alert">
              {error}
            </p>
          )}
        </>
      }
      confirmLabel="Ask again"
      onConfirm={confirm}
      onCancel={onClose}
      busy={busy}
    />
  )
}

const FORM_ID = 'move-sale'

function MoveModal({
  sale,
  to,
  change,
  onClose,
}: {
  sale: SaleView
  to: SaleStatus
  change: ChangeSale
  onClose: () => void
}) {
  const [deliveredOn, setDeliveredOn] = useState(() => madridDate(new Date()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { ref, title, buyer, facts } = sale

  const texts: Partial<Record<SaleStatus, { title: string; text: ReactNode; confirm: string }>> = {
    paid: {
      title: `Mark ${ref} as paid?`,
      text: `${formatDisplayPrice(sale.totalCents)} from ${buyer.name} is in the gallery’s account. The piece becomes Sold, and from then on its delivery and what it was sold for can’t change.${
        sale.payment.linkUrl ? ' The payment link is closed.' : ''
      }`,
      confirm: 'Mark as paid',
    },
    released: {
      title: `Release ${ref}?`,
      text: `The offer to ${buyer.name} ends and “${title}” is available again. ${ref} stays in the list as Released.${
        sale.payment.linkUrl ? ' The payment link is closed.' : ''
      }`,
      confirm: 'Release',
    },
    packing: {
      title: `Start packing “${title}”?`,
      text: `${sale.artist} packs it, and marks it as packed on their sale page, with its photos.`,
      confirm: 'Start packing',
    },
    ready_for_pickup: {
      title: `Is “${title}” ready for pickup?`,
      text: facts.insuranceRef
        ? `It’s packed and insured with Secursus, reference ${facts.insuranceRef}.`
        : 'It’s packed. The gallery doesn’t insure this delivery.',
      confirm: 'Ready for pickup',
    },
    shipped: {
      title: `Mark ${ref} as shipped?`,
      text: facts.trackingRef
        ? `The courier has it, tracking ${facts.trackingRef}. Tell ${buyer.name} by email: no message leaves from here yet.`
        : `It’s on its way to ${buyer.name}.`,
      confirm: 'Mark as shipped',
    },
    delivered: {
      title: `Mark ${ref} as delivered?`,
      text: `${buyer.name} can return it within 14 days of that day. The artist is paid after them.`,
      confirm: 'Mark as delivered',
    },
  }
  const shown = texts[to]
  if (!shown) return null

  const confirm = async () => {
    setBusy(true)
    const failed = await change(`${ref}: ${STATUS_LABELS[to]}.`, 'POST', {
      action: 'move',
      from: sale.status,
      to,
      ...(to === 'delivered' && { deliveredOn }),
    })
    setBusy(false)
    if (failed) setError(failed)
    else onClose()
  }

  return (
    <AdminConfirmModal
      icon={null}
      title={shown.title}
      message={
        <form
          id={FORM_ID}
          className={detail.main}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void confirm()
          }}
        >
          <p className={detail.nextStepSentence}>{shown.text}</p>
          {to === 'delivered' && (
            <Field
              id="sale-delivered-on"
              label="Delivered on"
              type="date"
              value={deliveredOn}
              onChange={setDeliveredOn}
            />
          )}
        </form>
      }
      warning={error}
      confirmLabel={shown.confirm}
      busyLabel="Saving…"
      busy={busy}
      destructive={to === 'released'}
      form={FORM_ID}
      onCancel={onClose}
    />
  )
}
