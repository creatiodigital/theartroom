'use client'

import { useState } from 'react'
import c from 'classnames'

import { AdminConfirmModal } from '@/components/admin/ui/AdminConfirmModal'
import { FeedbackBar } from '@/components/admin/ui/FeedbackBar'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { formatDisplayPrice } from '@/lib/editions/formatDisplayPrice'
import { EXAMPLE_ORIGINAL_PRICE_CENTS } from '@/lib/galleristCut/panelView'
import { isValidGalleryCommissionPct } from '@/lib/galleryCommission'
import {
  INVALID_BUY_NOW_CAP,
  originalsSplit,
  parseBuyNowCap,
} from '@/lib/uniqueSales/originalsPricing'

import { saveOriginalsTerms } from '@/app/admin/settings/actions'

import styles from './AdminPricing.module.scss'
import { dateLabel, INVALID_PCT, parsePct, pctLabel } from './format'

export type OriginalsTerms = {
  /** null until the super admin sets it: the gallery never assumes a rate. */
  commissionPct: number | null
  buyNowCapCents: number
  /** The last save, ISO; null until the first one. */
  changedAt: string | null
}

const pctText = (pct: number | null) => (pct === null ? 'not set' : pctLabel(pct))
const fieldsOf = (terms: OriginalsTerms) => ({
  pct: terms.commissionPct === null ? '' : String(terms.commissionPct),
  cap: String(terms.buyNowCapCents / 100),
})
const example = (pct: number) => originalsSplit(EXAMPLE_ORIGINAL_PRICE_CENTS, pct)

/**
 * Admin › Sales › Pricing, the Originals block (docs/unique-sales UQ2): the general commission, taken
 * out of the piece's price, and the Buy original cap. The super admin's; another admin reads it. One Save
 * for both, which asks first. A change moves no price, only the split of later sales.
 */
export function OriginalsCard({ canEdit, terms }: { canEdit: boolean; terms: OriginalsTerms }) {
  const [saved, setSaved] = useState(terms)
  const [text, setText] = useState(() => fieldsOf(terms))
  // Silent until Save (the app's form rule), as the prints' card.
  const [invalid, setInvalid] = useState({ pct: false, cap: false })
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  )

  // Empty means "not set yet": fine until a commission has been saved once.
  const pctOf = (value: string) => {
    if (value.trim() === '') return saved.commissionPct === null ? null : undefined
    const pct = parsePct(value)
    return isValidGalleryCommissionPct(pct) ? pct : undefined
  }
  const pct = pctOf(text.pct)
  const cap = parseBuyNowCap(text.cap)
  const stored = fieldsOf(saved)
  const dirty = text.pct.trim() !== stored.pct || text.cap.trim() !== stored.cap
  const pctChanged = pct !== undefined && pct !== saved.commissionPct
  const capChanged = cap !== null && cap !== saved.buyNowCapCents
  // The example keeps the last valid figure while the field holds something else.
  const shownPct = pct === undefined ? saved.commissionPct : pct

  const onSave = () => {
    if (pct === undefined || cap === null) {
      setInvalid({ pct: pct === undefined, cap: cap === null })
      return
    }
    if (!pctChanged && !capChanged) {
      // "2,000" for a saved 2000: nothing to change.
      setText(stored)
      return
    }
    setConfirmOpen(true)
  }

  const onConfirm = async () => {
    if (pct === undefined || cap === null) return
    setBusy(true)
    const res = await saveOriginalsTerms({ commissionPct: pct, buyNowCapCents: cap }).catch(() => ({
      ok: false as const,
      error: 'The change wasn’t saved. Please try again.',
    }))
    setBusy(false)
    setConfirmOpen(false)
    if (!res.ok) {
      setFeedback({ tone: 'error', message: res.error })
      return
    }
    const next = {
      commissionPct: res.commissionPct,
      buyNowCapCents: res.buyNowCapCents,
      changedAt: res.changedAt,
    }
    setSaved(next)
    setText(fieldsOf(next))
    setFeedback({
      tone: 'success',
      message: `Commission on originals: ${pctText(next.commissionPct)}. Buy original cap: ${formatDisplayPrice(next.buyNowCapCents)}.`,
    })
  }

  const confirmTitle =
    pctChanged && capChanged
      ? 'Change the commission on originals and the Buy original cap?'
      : pctChanged
        ? `Change the commission on originals to ${pctText(pct)}?`
        : `Change the Buy original cap to ${cap === null ? '' : formatDisplayPrice(cap)}?`

  const split = shownPct === null ? null : example(shownPct)

  return (
    <section className={styles.card} aria-labelledby="originals-title">
      <div className={styles.cardHead}>
        <h2 id="originals-title" className={styles.cardTitle}>
          Originals
        </h2>
        <span className={styles.cardSub}>
          The price is what the buyer pays for the piece. The commission comes out of it, and the
          artist earns the rest.
        </span>
      </div>

      {feedback && (
        <FeedbackBar tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.tone === 'success' && <strong>Saved.</strong>} {feedback.message}
        </FeedbackBar>
      )}

      {canEdit ? (
        <form
          className={styles.row}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            onSave()
          }}
        >
          <div className={styles.field}>
            <label htmlFor="originals-commission" className={styles.label}>
              General commission
            </label>
            <div className={styles.inputWrap}>
              <Input
                id="originals-commission"
                type="text"
                inputMode="decimal"
                size="bare"
                inputClassName={styles.input}
                value={text.pct}
                invalid={invalid.pct}
                onChange={(e) => {
                  const value = e.target.value
                  setText((t) => ({ ...t, pct: value }))
                  if (invalid.pct && pctOf(value) !== undefined) {
                    setInvalid((v) => ({ ...v, pct: false }))
                  }
                }}
                autoComplete="off"
              />
              <span className={styles.suffix} aria-hidden="true">
                %
              </span>
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor="originals-cap" className={styles.label}>
              Buy original cap
            </label>
            <div className={styles.inputWrap}>
              <Input
                id="originals-cap"
                type="text"
                inputMode="numeric"
                size="bare"
                inputClassName={c(styles.input, styles.inputEuro)}
                value={text.cap}
                invalid={invalid.cap}
                onChange={(e) => {
                  const value = e.target.value
                  setText((t) => ({ ...t, cap: value }))
                  if (invalid.cap && parseBuyNowCap(value) !== null) {
                    setInvalid((v) => ({ ...v, cap: false }))
                  }
                }}
                autoComplete="off"
              />
              <span className={styles.prefix} aria-hidden="true">
                €
              </span>
            </div>
          </div>
          <Button
            type="submit"
            variant="bare"
            font="dashboard"
            className={styles.save}
            disabled={!dirty || busy}
          >
            Save
          </Button>
          {dirty ? (
            <span className={styles.unsaved}>
              Not saved yet. Currently {pctText(saved.commissionPct)} and{' '}
              {formatDisplayPrice(saved.buyNowCapCents)}.
            </span>
          ) : (
            saved.changedAt && (
              <span className={styles.meta}>Last changed {dateLabel(saved.changedAt)}.</span>
            )
          )}
        </form>
      ) : (
        <dl className={styles.facts}>
          <div>
            <dt className={styles.label}>General commission</dt>
            <dd>{saved.commissionPct === null ? '—' : pctLabel(saved.commissionPct)}</dd>
          </div>
          <div>
            <dt className={styles.label}>Buy original cap</dt>
            <dd>{formatDisplayPrice(saved.buyNowCapCents)}</dd>
          </div>
        </dl>
      )}
      {(invalid.pct || invalid.cap) && (
        <p className={styles.error} role="alert">
          {[invalid.pct && INVALID_PCT, invalid.cap && INVALID_BUY_NOW_CAP]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}

      {saved.commissionPct === null && (
        <p className={styles.notSet}>
          <strong>Not set yet.</strong> No original can be approved for sale until the general
          commission is saved.
        </p>
      )}

      {split && shownPct !== null && (
        <div className={c(styles.example, styles.exampleSingle)} aria-live="polite">
          <span className={styles.exampleTitle}>Example</span>

          <span className={styles.exampleLabel}>Price, paid by the buyer</span>
          <span className={styles.exampleValue}>
            {formatDisplayPrice(EXAMPLE_ORIGINAL_PRICE_CENTS)}
          </span>

          <span className={styles.exampleLabel}>Gallery commission</span>
          <span className={styles.exampleValue}>
            {formatDisplayPrice(split.commissionCents)} ({pctLabel(shownPct)})
          </span>

          <span className={styles.exampleTotalLabel}>The artist earns</span>
          <span className={styles.exampleTotalValue}>{formatDisplayPrice(split.artistCents)}</span>

          <span className={styles.exampleNote}>
            Shipping, VAT and any duties are added at checkout, with no commission on them.
          </span>
        </div>
      )}

      <p className={styles.footnote}>
        Originals priced up to the Buy original cap show their price and can be bought online. Above
        it, the price isn’t shown and the buyer inquires first. Changing the commission moves no
        price: it changes what the artist earns on originals sold from then on.
        {!canEdit && ' Only the super admin can change these.'}
      </p>

      {confirmOpen && pct !== undefined && cap !== null && (
        <AdminConfirmModal
          title={confirmTitle}
          message={
            <div className={styles.dialog}>
              {pctChanged && pct !== null && (
                <p>
                  The gallery’s commission on originals goes from {pctText(saved.commissionPct)} to{' '}
                  <strong>{pctLabel(pct)}</strong> of the price. On a{' '}
                  {formatDisplayPrice(EXAMPLE_ORIGINAL_PRICE_CENTS)} piece, the artist earns{' '}
                  <strong>{formatDisplayPrice(example(pct).artistCents)}</strong>
                  {saved.commissionPct !== null &&
                    ` instead of ${formatDisplayPrice(example(saved.commissionPct).artistCents)}`}
                  . No price changes, and originals already sold keep the commission they were sold
                  with.
                </p>
              )}
              {capChanged && (
                <p>
                  Originals up to <strong>{formatDisplayPrice(cap)}</strong> show their price and
                  can be bought online, instead of up to {formatDisplayPrice(saved.buyNowCapCents)}.
                  Above it, the price isn’t shown.
                </p>
              )}
            </div>
          }
          confirmLabel={
            pctChanged && capChanged
              ? 'Change both'
              : `Change to ${pctChanged ? pctText(pct) : formatDisplayPrice(cap)}`
          }
          busyLabel="Saving…"
          busy={busy}
          icon={null}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void onConfirm()}
        />
      )}
    </section>
  )
}
